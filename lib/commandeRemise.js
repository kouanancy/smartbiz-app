// Remise sur une commande — calculs partagés par Nouvelle commande
// (app/(app)/nouvelle/page.js), le détail d'une commande et sa
// modification (app/(app)/commandes/[id]/page.js, .../modifier/page.js,
// .../acompte/page.js), la confirmation/le reçu (components/Receipt.js)
// et le formulaire de retour (app/(app)/commandes/[id]/retour/page.js) —
// jamais dupliqués sous une autre forme. Voir supabase-commande-remise-
// migration.sql pour l'équivalent côté base (remise_montant, contrainte,
// caisse, dîme, retours).

export const REMISE_TYPES = ["pourcentage", "montant"];

// % : appliqué au total de la commande (articles + livraison, fourni par
// l'appelant), arrondi au franc. F CFA : la valeur saisie elle-même,
// arrondie au franc (protège seulement d'une saisie décimale). Valeur
// vide, nulle ou <= 0 : aucune remise.
export function calculerRemiseMontant({ type, valeur, totalCommande }) {
  const v = Number(valeur);
  if (!type || !v || v <= 0) return 0;
  if (type === "pourcentage") return Math.round((v / 100) * totalCommande);
  return Math.round(v);
}

// Même règle que la contrainte commandes_remise_montant_check côté base
// (supabase-commande-remise-migration.sql) : une remise nulle est
// toujours valide (y compris à marge nulle ou négative), une remise non
// nulle doit rester strictement inférieure à la marge BRUTE (avant
// remise, cadeaux offerts déjà déduits).
export function remiseValide({ remiseMontant, marge }) {
  return remiseMontant >= 0 && (remiseMontant === 0 || remiseMontant < marge);
}

// commande.commande_acomptes (embed Supabase) ou commande.acomptes
// (forme transmise à Receipt.js, voir app/(app)/nouvelle/page.js) — les
// deux noms coexistent selon l'appelant, jamais les deux à la fois.
export function totalAcompteVerse(commande) {
  return (commande.commande_acomptes || commande.acomptes || []).filter((a) => a.statut === "verse").reduce((s, a) => s + a.montant, 0);
}

// Marge réelle de la commande = marge brute - remise (voir README.md,
// section Remise) : jamais stockée telle quelle, toujours recalculée ici
// à partir de commande.marge (brute, inchangée par la remise) et
// commande.remise_montant.
export function margeNette(commande) {
  return (commande.marge || 0) - (commande.remise_montant || 0);
}

// Total des articles, net de la remise — jamais négatif (remise_montant
// < marge <= ca en pratique, mais Math.max(0, ...) reste un filet de
// sécurité d'affichage, jamais une règle métier supplémentaire).
export function totalArticlesNet(commande) {
  return Math.max(0, (commande.ca || 0) - (commande.remise_montant || 0));
}

// Reste à payer des articles seuls (jamais les frais de livraison,
// toujours dus à la livraison, jamais avançables par un acompte ni
// réduits par une remise au-delà de ce qu'elle réduit déjà le total des
// articles — voir README.md, section Acomptes).
export function resteAPayerArticles(commande) {
  if (commande.paye_totalite) return 0;
  return Math.max(0, totalArticlesNet(commande) - totalAcompteVerse(commande));
}

export function totalALaLivraison(commande) {
  return resteAPayerArticles(commande) + (commande.livraison_frais || 0);
}

// Aperçu côté écran du montant net d'un retour (formulaire de retour,
// avant confirmation) — même formule que enregistrer_retour() côté base
// (supabase-commande-remise-migration.sql), purement indicative : le
// montant réellement remboursé vient toujours du serveur, jamais recalculé
// ni appliqué localement.
export function montantRetourNetPreview({ commande, montantBrut }) {
  if (!commande.ca || !commande.remise_montant) return montantBrut;
  const ratio = Math.max(0, (commande.ca - commande.remise_montant) / commande.ca);
  return Math.round(montantBrut * ratio);
}
