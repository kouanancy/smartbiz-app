"use client";

import { supabase } from "@/lib/supabaseClient";

// Lien public court pour le bouton « Envoyer sur WhatsApp » de la
// confirmation de commande (components/Receipt.js,
// components/PrintPreviewModal.js) — voir supabase-confirmations-
// publiques-migration.sql pour le bucket privé confirmations-pdf, la
// table confirmations_publiques (RLS : la boutique authentifiée gère ses
// propres lignes, aucun accès direct pour anon) et la fonction security
// definer lire_confirmation_publique(), seul chemin de lecture publique,
// par code exact uniquement.

const DUREE_VALIDITE_JOURS = 30;
// Alphabet volontairement sans caractères ambigus à l'oeil (0/O, 1/l/I) :
// un lien peut être recopié à la main ou lu à voix haute au client.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
// >= 10 caractères exigés par la demande ; marge au-delà (58^14 >> le
// nombre de commandes que cette app traitera jamais), jamais séquentiel
// (crypto.getRandomValues, pas un compteur).
const LONGUEUR_CODE = 14;
const TENTATIVES_MAX = 5;

function genererCode() {
  const octets = new Uint8Array(LONGUEUR_CODE);
  crypto.getRandomValues(octets);
  return Array.from(octets, (o) => CODE_ALPHABET[o % CODE_ALPHABET.length]).join("");
}

// "<business_id>/<commande_id>.pdf" — déterministe par commande (jamais
// un nom tiré au sort pour le fichier lui-même) : un nouvel appel
// remplace donc simplement l'ancien PDF (upsert ci-dessous) plutôt que
// d'en accumuler un par clic, et garantit que tout lien déjà partagé
// (ancien ou réutilisé) pointe toujours vers la version la plus récente
// de la confirmation. commande_id (uuid aléatoire, jamais exposé
// publiquement — seul commandes.numero, séquentiel, l'est) suffit à
// rendre ce chemin non devinable ; le bucket lui-même reste de toute
// façon privé (voir la migration), et le code public ci-dessous est un
// identifiant entièrement distinct de ce chemin de fichier.
function cheminPdf(businessId, commandeId) {
  return `${businessId}/${commandeId}.pdf`;
}

// Dépose/remplace le PDF (le blob vient de l'appelant, déjà assemblé par
// le même mécanisme que le bouton « Télécharger en PDF » — jamais
// régénéré différemment ici), puis réutilise un lien public déjà existant
// et non expiré pour cette commande, ou en crée un nouveau. Renvoie le
// seul `code` (jamais une URL complète : composer le lien public avec
// `window.location.origin` reste la responsabilité de l'appelante, qui
// seule connaît son origine réelle — production, prévisualisation,
// local...).
export async function obtenirLienConfirmationPublique({ businessId, commandeId, pdfBlob }) {
  const path = cheminPdf(businessId, commandeId);
  const { error: uploadError } = await supabase.storage.from("confirmations-pdf").upload(path, pdfBlob, {
    upsert: true,
    contentType: "application/pdf",
  });
  if (uploadError) throw uploadError;

  const nowIso = new Date().toISOString();
  const { data: existant, error: lectureError } = await supabase
    .from("confirmations_publiques")
    .select("code")
    .eq("commande_id", commandeId)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lectureError) throw lectureError;
  if (existant?.code) return existant.code;

  const expiresAt = new Date(Date.now() + DUREE_VALIDITE_JOURS * 24 * 60 * 60 * 1000).toISOString();
  for (let tentative = 0; tentative < TENTATIVES_MAX; tentative++) {
    const code = genererCode();
    const { error: insertError } = await supabase.from("confirmations_publiques").insert({
      code,
      commande_id: commandeId,
      business_id: businessId,
      pdf_path: path,
      expires_at: expiresAt,
    });
    if (!insertError) return code;
    // 23505 = violation de contrainte unique sur `code` (collision,
    // extrêmement improbable vu la longueur/l'alphabet mais pas
    // impossible) : retente avec un nouveau code plutôt que d'échouer
    // tout de suite. Toute autre erreur (réseau, RLS, bucket absent...)
    // remonte directement à l'appelante.
    if (insertError.code !== "23505") throw insertError;
  }
  throw new Error("Impossible de générer un code de confirmation unique.");
}
