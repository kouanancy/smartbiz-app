"use client";

// Bloc de résumé chiffré (Total articles / Frais de livraison / Total à
// payer / Marge réelle estimée), réutilisé partout où une commande
// affiche ce résumé côté écran : Nouvelle commande
// (app/(app)/nouvelle/page.js), modification et consultation d'une
// commande existante (app/(app)/commandes/[id]/page.js) — un seul
// endroit pour la règle "Mobile Money" plutôt que de la dupliquer 3 fois
// avec un risque de divergence. Voir components/Receipt.js pour la
// version imprimée/confirmation, structurellement différente (mise en
// page A4, badge aux couleurs figées indépendantes du thème), qui
// applique la même règle séparément.
//
// dejaPaye vient de commandes.paye_totalite — coché explicitement à la
// création ou à la modification (jamais déduit de paiement_mode, qui ne
// décrit que le moyen de paiement choisi, Mobile Money ou Espèces, pas si
// la commande est réglée). Quand vrai, le montant des articles est déjà
// réglé ("Déjà payé") et exclu du total encore dû — seuls les frais de
// livraison restent à percevoir à la livraison ; sinon le total dû reste
// articles + livraison.
export default function ResumeCommandeTotaux({
  t,
  fmt,
  totalArticles,
  fraisLivraison,
  dejaPaye = false,
  margeReelle,
  toujoursAfficherFraisLivraison = false,
  // Remise (voir lib/commandeRemise.js, README.md section Remise) —
  // remiseMontant déjà converti en F CFA par l'appelant (calculerRemiseMontant()),
  // jamais recalculé ici. remiseType/remiseValeur ne servent qu'à
  // l'étiquette ("Remise (−10 %)" pour un pourcentage, "Remise" seule
  // sinon) — purement déclaratifs, comme commandes.remise_type/
  // remise_valeur côté base. La ligne n'apparaît que si remiseMontant > 0 ;
  // margeReelle reste le paramètre reçu (marge BRUTE, inchangée) — ce
  // composant seul soustrait remiseMontant pour l'affichage net, un seul
  // endroit pour ce calcul plutôt que de le dupliquer chez chaque appelant.
  remiseMontant = 0,
  remiseType = null,
  remiseValeur = null,
}) {
  const totalArticlesNet = Math.max(0, totalArticles - remiseMontant);
  const totalDu = dejaPaye ? fraisLivraison : totalArticlesNet + fraisLivraison;
  const margeNette = margeReelle != null ? margeReelle - remiseMontant : null;

  return (
    <div className="sb-resume-commande">
      <div>
        <span>{t("commandes.totalArticles")}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <strong>{fmt(totalArticles)}</strong>
          {dejaPaye && <span className="sb-badge sb-badge-emerald" style={{ fontSize: 10.5, padding: "2px 7px" }}>{t("commandes.dejaPayeBadge")}</span>}
        </span>
      </div>
      {remiseMontant > 0 && (
        <div>
          <span>{remiseType === "pourcentage" ? t("commandes.remiseLabelPourcentage", { valeur: remiseValeur }) : t("commandes.remiseLabel")}</span>
          <strong style={{ color: "var(--coral)" }}>− {fmt(remiseMontant)}</strong>
        </div>
      )}
      {(toujoursAfficherFraisLivraison || fraisLivraison > 0) && (
        <div>
          <span>{t("commandes.fraisLivraison")}</span>
          <strong>{fmt(fraisLivraison)}</strong>
        </div>
      )}
      <div className="sb-resume-total">
        <span>{dejaPaye ? t("commandes.totalAPayerLivraison") : t("commandes.totalAPayer")}</span>
        <strong>{fmt(totalDu)}</strong>
      </div>
      {margeNette != null && (
        <div>
          <span>{t("commandes.margeEstimee")}</span>
          <strong style={{ color: margeNette >= 0 ? "var(--emerald)" : "var(--coral)" }}>{fmt(margeNette)}</strong>
        </div>
      )}
    </div>
  );
}
