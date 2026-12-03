// Normalisation et détection de doublons par mots-clés, partagées entre
// la commande fournisseur (app/(app)/achats/commandes/[id]/page.js) et la
// création d'un nouvel article dans une réception
// (app/(app)/achats/[id]/page.js) — un seul endroit pour cette logique,
// via components/ArticleDuplicateSuggestions.js. Reprend exactement le
// même principe que normaliser_nom_article() côté base
// (supabase-commandes-fournisseurs-migration.sql), qui porte le vrai
// refus à la création d'un article : ceci n'est qu'une suggestion
// anticipée côté client, jamais la seule protection contre un doublon.

// Retire les accents (NFD + suppression des marques combinantes),
// remplace tirets/underscores par des espaces, ne garde que lettres et
// chiffres, puis découpe en mots non vides — "Freetress Gogo-Curl" et
// "gogo curl" donnent tous deux ["gogo", "curl", ...].
export function motsNormalises(nom) {
  return (nom || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// Même ensemble de mots (ordre indifférent) une fois normalisés — "nom
// identique après normalisation", utilisé pour signaler un nom de
// nouvel article déjà saisi sur une autre ligne du même document.
export function nomsIdentiquesApresNormalisation(a, b) {
  const wa = [...motsNormalises(a)].sort();
  const wb = [...motsNormalises(b)].sort();
  return wa.length > 0 && wa.join(" ") === wb.join(" ");
}

// Un article correspond si TOUS les mots de la recherche apparaissent
// (en sous-chaîne, ordre indifférent) dans son nom normalisé — "gogo
// curl" trouve "Freetress Gogo curl crochet 2".
export function rechercherArticlesParMotsCles(query, articles) {
  const mots = motsNormalises(query);
  if (mots.length === 0) return [];
  return (articles || []).filter((a) => {
    const nomNormalise = motsNormalises(a.nom).join(" ");
    return mots.every((m) => nomNormalise.includes(m));
  });
}
