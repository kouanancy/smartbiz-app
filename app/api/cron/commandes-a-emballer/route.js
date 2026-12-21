import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { t } from "@/lib/i18n";

const VAPID_SUBJECT = "mailto:koua.nancy@gmail.com";

// Route serveur (jamais exposée au navigateur) : déclenchée une fois par
// jour par Vercel Cron (voir vercel.json, "0 20 * * *"), même mécanisme
// et même protection CRON_SECRET que app/api/cron/expiration-reminders et
// app/api/cron/rapport-hebdo. Abidjan n'observe jamais l'heure d'été
// (UTC+0 toute l'année) : "0 20 * * *" en UTC correspond donc exactement
// à 20h heure d'Abidjan, sans aucune conversion ni créneau horaire
// séparé par boutique à gérer — largement dans les capacités du plan
// Vercel Hobby déjà utilisé par les 3 autres tâches planifiées de ce
// projet (une exécution par jour, à une heure fixe choisie par tâche).
//
// commandes_a_emballer_par_boutique() (supabase-commandes-a-emballer-
// migration.sql) ne fait qu'un SELECT en lecture seule : aucun effet sur
// le stock, les totaux ou la caisse. Le regroupement par boutique, le
// message bilingue (fr/en) et la notification elle-même sont construits
// ici, jamais en SQL — voir enregistrer_notification_commandes_a_emballer()
// pour la déduplication quotidienne (clé d'unicité par boutique et par
// date) et le remplacement du rappel non lu de la veille, toujours en SQL
// pur (un ON CONFLICT ciblant un index unique partiel ne peut pas
// s'écrire depuis un upsert générique PostgREST, voir le commentaire de
// cette fonction).
export async function GET(request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("[commandes-a-emballer] CRON_SECRET absente : rappel désactivé.");
    return Response.json({ error: "CRON_SECRET manquante" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[commandes-a-emballer] SUPABASE_SERVICE_ROLE_KEY absente : rappel ignoré.");
    return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY manquante" }, { status: 500 });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: lignes, error } = await supabaseAdmin.rpc("commandes_a_emballer_par_boutique");
  if (error) {
    console.error("[commandes-a-emballer] échec de commandes_a_emballer_par_boutique :", error);
    return Response.json({ error: error.message }, { status: 500 });
  }

  // Regroupement par boutique — une ligne par commande à emballer en
  // entrée (déjà triée business_id, created_at par la fonction SQL),
  // jamais une agrégation recalculée différemment ici.
  const parBoutique = new Map();
  for (const l of lignes || []) {
    if (!parBoutique.has(l.business_id)) {
      parBoutique.set(l.business_id, { business_name: l.business_name, langue: l.langue || "fr", numeros: [] });
    }
    parBoutique.get(l.business_id).numeros.push(l.numero);
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const pushDisponible = Boolean(vapidPublicKey && vapidPrivateKey);
  if (pushDisponible) webpush.setVapidDetails(VAPID_SUBJECT, vapidPublicKey, vapidPrivateKey);

  const lien = "/commandes?statut=en_attente";
  const resultats = [];

  for (const [businessId, { langue, numeros }] of parBoutique) {
    try {
      // 3 numéros maximum dans le texte, puis "et k autre(s)" — jamais une
      // liste qui s'allonge indéfiniment dans une notification censée
      // rester courte (push comme cloche).
      const visibles = numeros.slice(0, 3);
      const reste = numeros.length - visibles.length;
      const liste = reste > 0 ? `${visibles.join(", ")} ${t(langue, "notifications.etAutres", { k: reste })}` : visibles.join(", ");
      const message = t(langue, "notifications.commandesAEmballerMessage", { n: numeros.length, liste });
      const titre = t(langue, "notifications.commandesAEmballerTitre");

      // Écrit la notification (cloche) avec déduplication quotidienne et
      // remplacement de l'éventuel rappel non lu de la veille — ne renvoie
      // true que si une notification a vraiment été créée cette fois-ci
      // (jamais déjà envoyée aujourd'hui pour cette boutique), seul cas où
      // une vraie notification Web Push doit suivre.
      const { data: nouvelle, error: notifError } = await supabaseAdmin.rpc("enregistrer_notification_commandes_a_emballer", {
        p_business_id: businessId,
        p_message: message,
        p_lien: lien,
      });
      if (notifError) throw notifError;

      let pushEnvoyes = 0;
      if (nouvelle && pushDisponible) {
        const { data: abonnements } = await supabaseAdmin
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("business_id", businessId);
        const payload = JSON.stringify({ title: titre, body: message, url: lien });
        const aSupprimer = [];
        for (const abo of abonnements || []) {
          try {
            await webpush.sendNotification({ endpoint: abo.endpoint, keys: { p256dh: abo.p256dh, auth: abo.auth } }, payload);
            pushEnvoyes += 1;
          } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) aSupprimer.push(abo.id);
            else console.error(`[commandes-a-emballer] échec d'envoi push pour l'abonnement ${abo.id} :`, err.message || err);
          }
        }
        if (aSupprimer.length > 0) await supabaseAdmin.from("push_subscriptions").delete().in("id", aSupprimer);
      }

      resultats.push({ business_id: businessId, nouvelle: Boolean(nouvelle), push: pushEnvoyes });
    } catch (err) {
      console.error(`[commandes-a-emballer] échec pour la boutique ${businessId} :`, err);
      resultats.push({ business_id: businessId, ok: false });
    }
  }

  return Response.json({ boutiques: resultats.length, resultats });
}
