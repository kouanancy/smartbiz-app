// Redimensionne une image avant envoi (components/ImageUploadField.js) si
// elle dépasse largement ce qu'aucun affichage de l'app n'a jamais besoin
// (le plus grand rendu d'une photo d'article reste une vignette de
// quelques centaines de pixels) — jamais de changement visible : la photo
// déjà hébergée s'affichait déjà réduite par le CSS (width/height des
// vignettes), seul le fichier transféré/stocké devient plus léger. Les
// photos déjà raisonnables (téléversées depuis un ordinateur, déjà
// compressées) ne sont jamais touchées : aucun agrandissement, aucun
// réencodage inutile en dessous du seuil.
const SEUIL_PAR_DEFAUT = 1600;
const QUALITE_JPEG = 0.88;

export async function redimensionnerImageSiNecessaire(file, { maxDimension = SEUIL_PAR_DEFAUT } = {}) {
  if (!file || !file.type?.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif") {
    return file;
  }
  if (typeof createImageBitmap !== "function") return file;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const { width, height } = bitmap;
  const plusGrandCote = Math.max(width, height);
  if (plusGrandCote <= maxDimension) {
    bitmap.close?.();
    return file;
  }

  const ratio = maxDimension / plusGrandCote;
  const largeur = Math.max(1, Math.round(width * ratio));
  const hauteur = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = largeur;
  canvas.height = hauteur;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, largeur, hauteur);
  bitmap.close?.();

  // PNG conservé en PNG (jamais de JPEG à la place : perdrait la
  // transparence d'un logo, un vrai changement visible) — seules les
  // dimensions baissent, sans perte de qualité ; les autres formats
  // (JPEG, WebP, photo d'appareil typique) ressortent en JPEG, format déjà
  // utilisé partout ailleurs dans l'app pour une photo d'article.
  const typeSortie = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, typeSortie, typeSortie === "image/jpeg" ? QUALITE_JPEG : undefined)
  );
  if (!blob) return file;

  // Si le réencodage ne fait pas vraiment gagner de place (rare, ex. image
  // déjà très compressée proche du seuil), le fichier d'origine reste
  // préférable : jamais un fichier plus lourd envoyé à la place de l'original.
  if (blob.size >= file.size) return file;

  const nomSortie = typeSortie === "image/png" ? file.name : file.name.replace(/\.\w+$/, "") + ".jpg";
  return new File([blob], nomSortie, { type: typeSortie });
}
