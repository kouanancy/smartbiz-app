// Détecte une erreur "chunk périmé" : un onglet resté ouvert (ou une icône
// d'application sur l'écran d'accueil, jamais réellement fermée) tente de
// charger un fichier JS/CSS d'un déploiement précédent, déjà retiré du
// serveur par le déploiement suivant — Next.js lève alors une ChunkLoadError
// (navigateurs à chunking Webpack/Turbopack classique) ou un échec
// d'import dynamique (modules ES). Sans récupération automatique, l'app
// reste bloquée sur un écran d'erreur générique jusqu'à ce que la personne
// pense elle-même à recharger manuellement — la cause la plus probable
// d'une app qui "ne s'ouvre plus" après une mise à jour, surtout sur
// téléphone (onglet ou PWA jamais vraiment fermé entre deux visites).
const MOTIF_CHUNK_PERIME = /ChunkLoadError|Loading chunk [\w.-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i;

export function estErreurChunkPerime(error) {
  const texte = `${error?.name || ""} ${error?.message || ""}`;
  return MOTIF_CHUNK_PERIME.test(texte);
}

// Une seule tentative de rechargement automatique par onglet
// (sessionStorage, jamais localStorage : propre à cet onglet, jamais
// partagé entre appareils ni persistant au-delà de sa fermeture) — évite
// une boucle de rechargement infinie si l'erreur persistait pour une
// toute autre raison qu'un déploiement récent.
const CLE_RECHARGEMENT_UNIQUE = "sb-chunk-reload-once";

export function rechargerUneFoisSiChunkPerime(error) {
  if (typeof window === "undefined" || !estErreurChunkPerime(error)) return false;
  if (window.sessionStorage.getItem(CLE_RECHARGEMENT_UNIQUE)) return false;
  window.sessionStorage.setItem(CLE_RECHARGEMENT_UNIQUE, "1");
  window.location.reload();
  return true;
}
