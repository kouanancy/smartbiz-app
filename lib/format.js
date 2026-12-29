const CURRENCY_CONFIG = {
  FCFA: { locale: "fr-FR", currency: "XOF" },
  EUR: { locale: "fr-FR", currency: "EUR" },
  USD: { locale: "en-US", currency: "USD" },
};

export const DEVISES = Object.keys(CURRENCY_CONFIG);

// devise vient de businesses.devise (FCFA par défaut). XOF n'a pas de
// sous-unité en ISO 4217, donc Intl arrondit déjà à 0 décimale pour FCFA
// sans traitement particulier ; EUR/USD gardent leurs centimes.
export const fmt = (n, devise = "FCFA") => {
  const conf = CURRENCY_CONFIG[devise] || CURRENCY_CONFIG.FCFA;
  return new Intl.NumberFormat(conf.locale, { style: "currency", currency: conf.currency }).format(n || 0);
};

// Format compact ("k"/"M") pour les étiquettes de valeur affichées en
// permanence au-dessus des barres des graphiques mensuels (Dashboard,
// Trésorerie) — notation "compact" d'Intl fait tout le travail (arrondi
// + suffixe déjà localisés), pas de recopie manuelle d'un seuil des
// milliers. minimumFractionDigits: 0 évite un ".0"/",0" superflu sur les
// devises à décimales (EUR/USD) quand le montant tombe rond une fois
// arrondi (XOF n'a de toute façon pas de décimale).
export const fmtCompact = (n, devise = "FCFA") => {
  const conf = CURRENCY_CONFIG[devise] || CURRENCY_CONFIG.FCFA;
  return new Intl.NumberFormat(conf.locale, {
    style: "currency",
    currency: conf.currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(n || 0);
};

// Largeur approximative (px) d'un caractère de l'étiquette de valeur
// (police à chasse fixe IBM Plex Mono, 10px — voir renderBarValueLabel
// dans Dashboard/Trésorerie) : ~0,63 × la taille de police pour une
// police monospace, mesuré empiriquement plutôt que recopié d'une table.
const LABEL_CHAR_WIDTH_PX = 6.3;

// Décide si les étiquettes de valeur d'un graphique en barres doivent
// basculer sur fmtCompact ci-dessus plutôt que fmt (valeur exacte) : la
// valeur la plus longue, une fois formatée en entier, doit tenir dans la
// largeur réellement disponible par barre — containerWidth (mesurée via
// lib/useElementWidth.js, jamais un nombre de barres seul : le même
// nombre de barres tient large sur desktop et déborde sur mobile) divisée
// par barSlots (barres réellement dessinées — catégories × séries, ex.
// CA + marge sur Trésorerie occupent deux fois plus de barres que le
// même nombre de catégories sur Dashboard). containerWidth à 0 (pas
// encore mesuré, ex. tout premier rendu avant que le ResizeObserver ne
// se déclenche) => compact par défaut : mieux vaut un texte compact
// affiché un bref instant qu'un débordement visible le temps de la
// première mesure.
export function shouldCompactLabels(values, barSlots, devise, containerWidth) {
  if (!containerWidth || !barSlots) return true;
  // -68px : largeur retirée par l'axe Y (YAxis width={40}/{44}) et par
  // les marges gauche/droite du graphique (margin={{ right: 10, left: 10
  // }}, voir Dashboard/Trésorerie — cette marge laisse un peu d'air aux
  // étiquettes des barres tout au bord, sinon rognées par le viewBox du
  // SVG) — la zone de tracé, seule à contenir des barres, est plus
  // étroite que le conteneur entier. ×0,85 sur le résultat : marge de
  // sécurité pour les espacements entre barres/groupes de barres
  // (category/bar gap), jamais comptés dans un simple "largeur ÷ nombre
  // de barres".
  const plotWidth = Math.max(containerWidth - 68, 0);
  const pxPerBar = (plotWidth / barSlots) * 0.85;
  const maxLabelLen = values.reduce((max, v) => Math.max(max, fmt(v, devise).length), 0);
  return maxLabelLen * LABEL_CHAR_WIDTH_PX > pxPerBar;
}

// langue vient de businesses.langue (fr par défaut) — distincte de la
// devise, qui pilote plutôt le format des nombres/montants ci-dessus.
export const dateLocale = (langue) => (langue === "en" ? "en-US" : "fr-FR");

export const monthLabel = (d, langue = "fr") =>
  d.toLocaleDateString(dateLocale(langue), { month: "short" }).replace(".", "");

// Normalise un numéro ivoirien local (ex. "07 01 22 33 44") au format
// international attendu par wa.me. Depuis la réforme de numérotation à
// 10 chiffres (2021), le 0 initial fait partie intégrante du numéro
// ivoirien — ce n'est pas un préfixe de tri à retirer pour l'international
// (contrairement à la France, par ex.) : +225 07 01 22 33 44 se compose
// bien de l'indicatif 225 suivi des 10 chiffres complets, 0 inclus. On ne
// fait donc jamais sauter ce 0, seulement ajouter 225 devant si absent.
// String(tel ?? "") plutôt que (tel || "") : si jamais un numéro arrivait
// ici comme nombre JS (ex. colonne mal typée, valeur convertie par erreur
// ailleurs), (tel || "") le laisserait tel quel et .replace() planterait —
// String(...) le convertit d'abord, sans jamais perdre de chiffre.
export function toWhatsAppNumber(tel) {
  const digits = String(tel ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("225")) return digits;
  return "225" + digits;
}

// Normalise le téléphone d'un·e CLIENT·E (components/Receipt.js, bouton
// « Envoyer sur WhatsApp ») — volontairement séparée de toWhatsAppNumber
// ci-dessus, qui suppose toujours un numéro ivoirien (le numéro de
// support de la boutique) : un numéro de client peut aussi être déjà
// international (+33, 0033...) ou étranger, jamais forcé sous l'indicatif
// 225 dans ces cas-là. Étapes, dans l'ordre : retirer espaces/points/
// tirets/parenthèses, puis un seul + ou 00 en tête (préfixe de
// composition international, jamais un chiffre du numéro lui-même) ;
// seulement ensuite, si le résultat fait exactement 10 chiffres (format
// ivoirien local 2021, 0 initial inclus — voir toWhatsAppNumber), ajouter
// l'indicatif 225 devant ; un numéro déjà préfixé 225 ou manifestement
// déjà international (longueur différente de 10) reste tel quel. Renvoie
// null (jamais une chaîne vide ni un numéro inventé) si le résultat ne
// contient rien d'autre que des chiffres plausibles pour un numéro de
// téléphone (8 à 15 chiffres) : l'appelante ouvre alors wa.me sans
// contact plutôt que vers un numéro faux.
export function normaliserTelephoneWhatsApp(telephone) {
  let digits = String(telephone ?? "").replace(/[\s.\-()]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 10) digits = `225${digits}`;
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

// Longueur par défaut (caractères) au-delà de laquelle un nom d'article
// est tronqué au milieu à l'écran (listes, tableaux, sélecteurs — voir
// tronquerMilieuNom ci-dessous et .sb-nom-tronque dans globals.css).
// Distincte de LONGUEUR_NOM_IMPRESSION (app/(app)/catalogue/page.js, 52,
// pensée pour une fiche catalogue nettement plus large) : les colonnes de
// tableau/sélecteurs de l'app sont en général plus étroites, d'où un
// seuil plus court par défaut. Reste surchargeable par appel
// (tronquerMilieuNom(nom, maxLen)) pour un contexte particulier.
export const LONGUEUR_NOM_ECRAN = 40;

// Tronque un nom au milieu plutôt qu'à la fin : la fin du nom (presque
// toujours la couleur/variante pour les articles vendus dans cette app,
// ex. "Blond", "Noir", "(Marron / Noir)") reste entièrement visible, seul
// le milieu disparaît derrière des points de suspension — « Perruque Lace
// Front 20 Pouces Naturelle Blond » devient « Perruque Lace Front 20…
// Blond » plutôt que « Perruque Lace Front 20 Pouces N… » qui masquerait
// la couleur. Utilisée aussi bien pour le catalogue imprimé
// (LONGUEUR_NOM_IMPRESSION) que pour les listes/tableaux/sélecteurs à
// l'écran (LONGUEUR_NOM_ECRAN ci-dessus, combinée à .sb-nom-tronque pour
// un filet de sécurité CSS si l'estimation en caractères ne correspond
// pas exactement à la largeur réellement disponible) — le nom complet
// reste de toute façon toujours affiché en entier sur la fiche détaillée
// de l'article et en attribut title (infobulle au survol).
//
// La "queue" à préserver est un groupe entre parenthèses en toute fin de
// nom s'il y en a un (ex. "( Marron / Noir )"), sinon le dernier mot
// séparé par un espace. Un simple split sur les espaces, sans ce cas
// particulier, casse dès que la parenthèse fermante est précédée d'un
// espace : "( Marron / Noir )" donnait alors dernierMot = ")" tout seul,
// perdant "Marron / Noir" — bug constaté en pratique avec un vrai
// catalogue (PDF fourni par l'utilisatrice), qui perdait justement la
// couleur pour les variantes multi-couleurs. Traiter le groupe entier
// entre parenthèses comme un seul bloc insécable évite aussi qu'une
// coupure tombe juste après le "(" ouvrant.
export function tronquerMilieuNom(nom, maxLen = LONGUEUR_NOM_ECRAN) {
  if (!nom || nom.length <= maxLen) return nom;
  const nomTrim = nom.trim();
  const matchParenFinale = nomTrim.match(/\(([^()]*)\)\s*$/);
  let queue;
  let avantQueue;
  if (matchParenFinale) {
    queue = matchParenFinale[0].trim();
    avantQueue = nomTrim.slice(0, matchParenFinale.index);
  } else {
    const mots = nomTrim.split(/\s+/);
    queue = mots[mots.length - 1];
    avantQueue = nomTrim.slice(0, nomTrim.length - queue.length);
  }
  const longueurDebut = Math.max(maxLen - queue.length - 1, 10);
  const debut = avantQueue.slice(0, longueurDebut).trimEnd();
  return `${debut}… ${queue}`;
}

// Initiales affichées à la place d'une photo pour une cliente (deux
// premières lettres du prénom si un seul mot, sinon une lettre de chacun
// des deux premiers mots — prénom puis nom) : "?" si le nom est absent.
// Partagé par ClientSelect (fiche résumée) et la liste des commandes
// (avatar rond), qui doivent rester identiques.
export function initiales(nom) {
  const mots = (nom || "").trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return (mots[0][0] + mots[1][0]).toUpperCase();
}
