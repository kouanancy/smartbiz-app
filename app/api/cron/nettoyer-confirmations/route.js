import { createClient } from "@supabase/supabase-js";

// Route serveur (jamais exposée au navigateur), déclenchée une fois par
// jour par Vercel Cron (voir vercel.json). Même protection CRON_SECRET
// que app/api/cron/expiration-reminders — voir ce fichier pour le détail
// du mécanisme (Vercel envoie "Authorization: Bearer <CRON_SECRET>"
// automatiquement sur les appels cron dès que la variable est
// configurée).
//
// Supprime les liens publics de confirmation (confirmations_publiques,
// voir supabase-confirmations-publiques-migration.sql) et leurs PDF de
// plus de 30 jours. Les lignes de métadonnées seules ne suffisent pas :
// une suppression SQL directe de storage.objects ne libère pas les
// octets réellement stockés — seule l'API Storage (clé service_role) le
// fait, d'où cette route plutôt qu'une simple fonction SQL planifiée.
export async function GET(request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("[nettoyer-confirmations] CRON_SECRET absente : nettoyage désactivé.");
    return Response.json({ error: "CRON_SECRET manquante" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[nettoyer-confirmations] SUPABASE_SERVICE_ROLE_KEY absente : nettoyage ignoré.");
    return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY manquante" }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const nowIso = new Date().toISOString();
  const { data: expirees, error: lectureError } = await admin
    .from("confirmations_publiques")
    .select("id, pdf_path")
    .lte("expires_at", nowIso);
  if (lectureError) {
    console.error("[nettoyer-confirmations] échec de lecture des liens expirés :", lectureError);
    return Response.json({ error: "db_error" }, { status: 500 });
  }
  if (!expirees || expirees.length === 0) {
    console.log("[nettoyer-confirmations] aucun lien expiré.");
    return Response.json({ liens_supprimes: 0, pdf_supprimes: 0 });
  }

  // Un même chemin peut apparaître plusieurs fois si plusieurs liens
  // (générations successives déjà expirées) ont partagé le même PDF —
  // en pratique rare (le chemin est déterministe par commande et déjà
  // remplacé à chaque nouvel envoi), mais dédupliqué par précaution avant
  // l'appel Storage.
  const chemins = [...new Set(expirees.map((e) => e.pdf_path))];
  const { error: storageError } = await admin.storage.from("confirmations-pdf").remove(chemins);
  if (storageError) {
    // Les fichiers n'ont pas pu être effacés : on ne supprime pas non plus
    // les lignes, pour ne pas perdre la trace de ce qu'il reste à
    // nettoyer — une prochaine exécution les reverra et réessaiera.
    console.error("[nettoyer-confirmations] échec de suppression Storage :", storageError);
    return Response.json({ error: "storage_error" }, { status: 500 });
  }

  const { error: deleteError } = await admin
    .from("confirmations_publiques")
    .delete()
    .in(
      "id",
      expirees.map((e) => e.id)
    );
  if (deleteError) {
    console.error("[nettoyer-confirmations] échec de suppression des lignes :", deleteError);
    return Response.json({ error: "db_error" }, { status: 500 });
  }

  console.log(`[nettoyer-confirmations] ${expirees.length} lien(s) et ${chemins.length} PDF supprimé(s).`);
  return Response.json({ liens_supprimes: expirees.length, pdf_supprimes: chemins.length });
}
