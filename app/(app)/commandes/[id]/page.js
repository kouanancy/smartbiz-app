"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Ban, Banknote, MessageCircle, MessageSquare, Percent, Pencil, Printer, RotateCcw, TruckIcon } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { quantiteRetourneeParLigne, quantiteRetournable, statutRetourCommande } from "@/lib/retours";
import { totalAcompteVerse, resteAPayerArticles } from "@/lib/commandeRemise";
import Receipt from "@/components/Receipt";
import ResumeCommandeTotaux from "@/components/ResumeCommandeTotaux";

const STATUT_BADGE_CLASS = {
  en_attente: "sb-badge-amber",
  livree: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

const COMMANDE_SELECT =
  "*, clients(nom, telephone, adresse, email), commande_lignes(id, article_id, quantite, prix_vente, prix_achat, frais_annexes, offert, articles(nom, unite, image_url)), commande_acomptes(id, montant, mode_paiement, date_versement, statut, rembourse_le, created_at), retours(id, numero, created_at, montant, mode_remboursement, retour_lignes(commande_ligne_id, article_id, quantite, montant, articles(nom)))";

// totalAcompteVerse()/resteAPayerArticles() viennent désormais de
// lib/commandeRemise.js (remise comprise) — un seul calcul partagé avec
// app/(app)/commandes/[id]/acompte/page.js, Nouvelle commande et le reçu,
// jamais dupliqué sous une autre forme.

// Mode de paiement repris pour l'acompte final de "Solder la commande" (qui
// n'en demande pas la saisie) : celui du dernier acompte déjà versé sur
// cette commande — il y en a toujours au moins un, ce bouton n'apparaissant
// que si aUnAcompte (voir le rendu plus bas).
function dernierModeAcompte(commande) {
  const verses = (commande.commande_acomptes || [])
    .filter((a) => a.statut === "verse")
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return verses[0]?.mode_paiement || "especes";
}

export default function CommandeDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);

  const [commande, setCommande] = useState(undefined);
  const [articles, setArticles] = useState([]);
  const [receipt, setReceipt] = useState(null);

  const [solderSaving, setSolderSaving] = useState(false);
  const [solderError, setSolderError] = useState("");

  async function chargerCommande() {
    const { data } = await supabase
      .from("commandes")
      .select(COMMANDE_SELECT)
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle();
    setCommande(data || null);
  }

  // La commande elle-même vient d'un chargement dédié (pas de la liste
  // paginée, qui ne connaît pas forcément cette commande) ; articles ne
  // sert qu'à vérifier le stock disponible lors du passage à "Livrée".
  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [, articlesRes] = await Promise.all([
        chargerCommande(),
        supabase.from("articles").select("*").eq("business_id", business.id).order("nom"),
      ]);
      if (!active) return;
      setArticles(articlesRes.data || []);
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargerCommande ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente pour ces mêmes valeurs
  }, [business?.id, params.id]);

  function reprint() {
    setReceipt({
      id: commande.id,
      numero: commande.numero,
      created_at: commande.created_at,
      client: commande.clients,
      lignes: commande.commande_lignes.map((l) => ({
        nom: l.articles?.nom ?? "—",
        unite: l.articles?.unite,
        image_url: l.articles?.image_url,
        quantite: l.quantite,
        prix_vente: l.prix_vente,
        prix_achat: l.prix_achat,
        frais_annexes: l.frais_annexes,
        offert: l.offert,
      })),
      ca: commande.ca,
      livraison_type: commande.livraison_type,
      livraison_zone: commande.livraison_zone,
      livraison_frais: commande.livraison_frais,
      paiement_mode: commande.paiement_mode,
      paiement_operateur: commande.paiement_operateur,
      paye_totalite: commande.paye_totalite,
      acomptes: commande.commande_acomptes || [],
      remise_type: commande.remise_type,
      remise_valeur: commande.remise_valeur,
      remise_montant: commande.remise_montant,
      commentaire: commande.commentaire,
      commentaire_visible: commande.commentaire_visible,
    });
  }

  async function marquerLivree() {
    // Une commande avec au moins un acompte versé ne peut être livrée que
    // soldée (commande.solde, mis à jour uniquement par solderCommande()
    // ci-dessous — jamais déduit du reste à payer en direct) — ce contrôle
    // existe déjà via le bouton désactivé plus bas (voir le rendu), répété
    // ici en garde-fou direct.
    if (totalAcompteVerse(commande) > 0 && !commande.solde) {
      window.alert(t("commandes.livraisonBloqueeAcompte", { montant: fmt(resteAPayerArticles(commande)) }));
      return;
    }

    const stockUpdates = [];
    for (const l of commande.commande_lignes) {
      const art = articles.find((a) => a.id === l.article_id);
      const nouveauStock = (art?.stock || 0) - l.quantite;
      if (nouveauStock < 0) {
        window.alert(t("commandes.stockInsuffisant", { nom: l.articles?.nom ?? t("commandes.stockInsuffisantDefaultNom") }));
        return;
      }
      stockUpdates.push({ articleId: l.article_id, nouveauStock });
    }

    const { error: statutError } = await supabase.from("commandes").update({ statut: "livree" }).eq("id", commande.id);
    if (statutError) {
      window.alert(t("commandes.livrerError", { message: statutError.message }));
      return;
    }

    await Promise.all(
      stockUpdates.map(({ articleId, nouveauStock }) =>
        supabase.from("articles").update({ stock: nouveauStock }).eq("id", articleId)
      )
    );
    setArticles((prev) =>
      prev.map((a) => {
        const upd = stockUpdates.find((u) => u.articleId === a.id);
        return upd ? { ...a, stock: upd.nouveauStock } : a;
      })
    );
    chargerCommande();
  }

  async function annulerCommande() {
    const confirmed = window.confirm(t("commandes.confirmAnnuler"));
    if (!confirmed) return;
    const { error } = await supabase.from("commandes").update({ statut: "annulee" }).eq("id", commande.id);
    if (error) {
      window.alert(t("commandes.annulerError", { message: error.message }));
      return;
    }
    chargerCommande();
  }

  // Encaisse le reste à payer en une seule action, sans saisie de montant
  // ni de mode de paiement (reprend celui du dernier acompte déjà versé,
  // voir dernierModeAcompte ci-dessus) : enregistre un dernier acompte pour
  // le reste exact (sauf s'il est déjà à 0 — plusieurs acomptes peuvent
  // avoir déjà tout couvert sans que la commande ait été explicitement
  // soldée), puis marque la commande soldée. Aucun bouton "Encaisser le
  // solde" séparé : un seul geste, "Solder la commande".
  async function solderCommande() {
    setSolderError("");
    setSolderSaving(true);
    try {
      const reste = resteAPayerArticles(commande);
      if (reste > 0) {
        const { error: acompteError } = await supabase.from("commande_acomptes").insert({
          commande_id: commande.id,
          business_id: business.id,
          montant: reste,
          mode_paiement: dernierModeAcompte(commande),
        });
        if (acompteError) throw acompteError;
      }
      const { error: soldeError } = await supabase.from("commandes").update({ solde: true }).eq("id", commande.id);
      if (soldeError) throw soldeError;
      await chargerCommande();
    } catch (err) {
      setSolderError(t("commandes.solderError", { message: err.message }));
    } finally {
      setSolderSaving(false);
    }
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;

  if (commande === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/commandes")}>
          <ArrowLeft size={15} /> {t("commandes.detailBackToList")}
        </button>
        <p className="sb-sub">{t("commandes.detailNotFound")}</p>
      </div>
    );
  }

  const enAttente = commande.statut === "en_attente";
  // Du plus ancien au plus récent — l'embed Supabase ne garantit aucun
  // ordre particulier, trié ici plutôt que de dépendre de l'ordre de
  // retour de la requête.
  const acomptes = [...(commande.commande_acomptes || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const totalAcompte = totalAcompteVerse(commande);
  const resteAPayer = resteAPayerArticles(commande);
  const aUnAcompte = totalAcompte > 0;
  // Persisté (commandes.solde), jamais déduit du reste à payer en direct :
  // une commande n'est soldée qu'après un clic explicite sur "Solder la
  // commande" (solderCommande() plus haut), même si des acomptes successifs
  // ont déjà couvert tout le total par ailleurs.
  const soldee = commande.solde === true;
  // "Ces commandes sont gérées depuis l'admin du site et restent en
  // lecture seule dans Doka" — même garde côté base (voir
  // verrouiller_commande_boutique_en_ligne()/verrouiller_commande_ligne_
  // boutique_en_ligne() dans supabase-boutique-en-ligne-migration.sql) :
  // les boutons d'action ci-dessous sont masqués en miroir de ce que la
  // base refuserait de toute façon.
  const estBoutiqueEnLigne = commande.source === "boutique_en_ligne";

  // Un seul calcul partagé avec le formulaire de retour (lib/retours.js) :
  // quantité déjà retournée par ligne, puis statut global de la commande
  // ('aucun' | 'partiel' | 'total') et présence d'au moins un article
  // encore retournable, qui conditionne à elle seule l'affichage du
  // bouton Retour ci-dessous.
  const retours = commande.retours || [];
  const retourneParLigne = quantiteRetourneeParLigne(retours);
  const statutRetour = statutRetourCommande(commande, retourneParLigne);
  const auMoinsUnRetournable = commande.commande_lignes.some((l) => quantiteRetournable(l, retourneParLigne) > 0);
  const livree = commande.statut === "livree";

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/commandes")}>
        <ArrowLeft size={15} /> {t("commandes.detailBackToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 18 }}>
        <div>
          <h1 className="sb-h1 sb-mono">{commande.numero}</h1>
          <p className="sb-sub">{new Date(commande.created_at).toLocaleDateString(dateLocale(business?.langue))}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {estBoutiqueEnLigne && (
            <span className="sb-badge sb-badge-muted" style={{ fontSize: 13, padding: "7px 12px" }}>
              {t("commandes.badgeBoutiqueEnLigne", { reference: commande.reference_externe })}
            </span>
          )}
          {enAttente && aUnAcompte && (
            <span className="sb-badge sb-badge-muted" style={{ fontSize: 13, padding: "7px 12px" }}>
              {t("commandes.reservee")}
            </span>
          )}
          <span className={`sb-badge ${STATUT_BADGE_CLASS[commande.statut] || "sb-badge-amber"}`} style={{ fontSize: 13, padding: "7px 12px" }}>
            {t(`common.commandeStatut.${commande.statut}`) || commande.statut}
          </span>
          {statutRetour !== "aucun" && (
            <span className="sb-badge sb-badge-coral" style={{ fontSize: 13, padding: "7px 12px" }}>
              {t(`commandes.retourStatut.${statutRetour}`)}
            </span>
          )}
        </div>
      </div>

      <div className="sb-split">

      {estBoutiqueEnLigne && (
        <div className="sb-card sb-split-col-1" style={{ marginBottom: 16, borderLeft: "3px solid var(--accent)" }}>
          <p style={{ fontSize: 13, margin: 0 }}>
            {t("commandes.boutiqueEnLigneInfo", { reference: commande.reference_externe })}
          </p>
        </div>
      )}

      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-receipt-print-info">
          <div className="sb-receipt-print-info-block">
            <h3>{t("receipt.printClient")}</h3>
            <div>
              <span>{t("receipt.printNom")}</span>
              <strong>{commande.clients?.nom ?? "—"}</strong>
            </div>
            <div>
              <span>{t("receipt.printTelephone")}</span>
              <strong>{commande.clients?.telephone ?? "—"}</strong>
            </div>
            <div>
              <span>{t("receipt.printAdresse")}</span>
              <strong>{commande.clients?.adresse || "—"}</strong>
            </div>
            <div>
              <span>{t("receipt.printEmail")}</span>
              <strong>{commande.clients?.email || "—"}</strong>
            </div>
          </div>
          <div className="sb-receipt-print-info-block">
            <h3>{t("receipt.printLivraisonPaiement")}</h3>
            <div>
              <span>{t("receipt.printLivraison")}</span>
              <strong>{commande.livraison_type === "livraison" ? commande.livraison_zone : t("receipt.recuperationBoutique")}</strong>
            </div>
            {commande.livraison_frais > 0 && (
              <div>
                <span>{t("receipt.printFraisLivraison")}</span>
                <strong>{fmt(commande.livraison_frais)}</strong>
              </div>
            )}
            <div>
              <span>{t("receipt.printPaiement")}</span>
              <strong>{commande.paiement_mode === "mobile_money" ? commande.paiement_operateur : t("receipt.paiementLivraison")}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Le récapitulatif + volet d'actions est placé ici, entrelacé entre
          deux cartes sb-split-col-1 (voir le commentaire sur .sb-split dans
          globals.css) : l'auto-placement CSS Grid range chaque colonne
          indépendamment de l'ordre du DOM, donc le reste de la colonne 1
          (articles, commentaire, acomptes, retours) continue de s'afficher
          dans son ordre naturel malgré ce déplacement — seul l'alignement
          de ce volet sticky avec le haut de la page en dépend. */}
      <aside className="sb-split-aside">
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandes.recapTitle")}</div>
        <ResumeCommandeTotaux
          t={t}
          fmt={fmt}
          totalArticles={commande.ca}
          fraisLivraison={commande.livraison_frais || 0}
          dejaPaye={commande.paye_totalite}
          margeReelle={commande.marge}
          remiseMontant={commande.remise_montant || 0}
          remiseType={commande.remise_type}
          remiseValeur={commande.remise_valeur}
        />
      </div>

      {/* Toutes les actions regroupées ici, juste sous le récapitulatif —
          aucune cachée dans une carte d'historique. Un bouton non
          applicable au statut est masqué, jamais seulement grisé (seule
          exception : "Livré" reste visible mais désactivé, avec son
          message d'explication juste en dessous, quand un reste à payer
          bloque la livraison — "Solder la commande" apparaît alors juste
          à côté pour lever ce blocage). "Annuler" reste séparé
          visuellement, plus discret, en bas. */}
      <div className="sb-detail-actions">
        {enAttente && !commande.paye_totalite && !soldee && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/commandes/${commande.id}/acompte`)}>
            <Banknote size={15} /> {t("commandes.ajouterAcompte")}
          </button>
        )}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/commandes/${commande.id}/remise`)}>
            <Percent size={15} /> {commande.remise_montant > 0 ? t("commandes.modifierRemise") : t("commandes.ajouterRemise")}
          </button>
        )}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/commandes/${commande.id}/commentaire`)}>
            <MessageSquare size={15} /> {commande.commentaire ? t("commandes.modifierCommentaire") : t("commandes.ajouterCommentaire")}
          </button>
        )}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/commandes/${commande.id}/modifier`)}>
            <Pencil size={15} /> {t("commandes.modifier")}
          </button>
        )}
        {enAttente && aUnAcompte && !soldee && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={solderCommande} disabled={solderSaving}>
            <Banknote size={15} /> {solderSaving ? t("commandes.saving") : t("commandes.solderCommande")}
          </button>
        )}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-primary" onClick={marquerLivree} disabled={aUnAcompte && !soldee}>
            <TruckIcon size={15} /> {t("commandes.livre")}
          </button>
        )}
        {enAttente && aUnAcompte && !soldee && (
          <p style={{ width: "100%", fontSize: 12.5, color: "var(--coral)", margin: 0 }}>
            {t("commandes.livraisonBloqueeAcompte", { montant: fmt(resteAPayer) })}
          </p>
        )}
        {/* Jamais affiché avec Livré ci-dessus (une commande est soit en
            attente, soit déjà livrée) — seulement pour une commande livrée
            qui a encore au moins un article retournable (lib/retours.js).
            En lecture seule pour une commande boutique en ligne, comme
            Livré/Modifier/Annuler : son remboursement éventuel se
            coordonne depuis le site. */}
        {livree && !estBoutiqueEnLigne && auMoinsUnRetournable && (
          <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/commandes/${commande.id}/retour`)}>
            <RotateCcw size={15} /> {t("commandes.retour")}
          </button>
        )}
        <button className="sb-btn sb-btn-ghost" onClick={reprint}>
          <Printer size={15} /> {t("commandes.confirmation")}
        </button>
        <button className="sb-btn sb-btn-ghost" onClick={reprint}>
          <MessageCircle size={15} /> {t("receipt.whatsappBtn")}
        </button>
        {solderError && <p style={{ width: "100%", fontSize: 12, color: "var(--coral)", margin: 0 }}>{solderError}</p>}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={annulerCommande}>
            <Ban size={15} /> {t("commandes.annuler")}
          </button>
        )}
      </div>
      </aside>

      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.articlesTitle")}
        </div>
        <table className="sb-table sb-table-cards">
          <thead>
            <tr>
              <th></th>
              <th>{t("receipt.tableArticle")}</th>
              <th style={{ textAlign: "right" }}>{t("receipt.tablePrixUnitaire")}</th>
              <th style={{ textAlign: "center" }}>{t("commandes.colQte")}</th>
              <th style={{ textAlign: "right" }}>{t("commandes.colSousTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {commande.commande_lignes.map((l) => (
              <tr key={l.id}>
                <td data-label="" style={{ width: 44 }}>
                  {l.articles?.image_url ? (
                    <div className="sb-thumb-upload">
                      <img src={l.articles.image_url} alt="" />
                    </div>
                  ) : null}
                </td>
                <td data-label={t("receipt.tableArticle")}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="sb-nom-tronque" title={l.articles?.nom ?? ""} style={{ flex: 1, minWidth: 0 }}>
                      {l.articles?.nom ? tronquerMilieuNom(l.articles.nom) : "—"}
                    </span>
                    {l.offert && (
                      <span className="sb-badge sb-badge-amber" style={{ fontSize: 11, flexShrink: 0 }}>
                        🎁 {t("receipt.cadeauOffertBadge")}
                      </span>
                    )}
                  </div>
                </td>
                <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("receipt.tablePrixUnitaire")}>
                  {fmt(l.prix_vente)}
                </td>
                <td className="sb-mono" style={{ textAlign: "center" }} data-label={t("commandes.colQte")}>
                  {l.quantite} {uniteLabel(l.articles?.unite)}
                </td>
                <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("commandes.colSousTotal")}>
                  {fmt(l.prix_vente * l.quantite)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Commentaire — note interne (voir supabase-commande-commentaire-
          migration.sql), toujours affichée en texte brut (jamais interprété
          comme du HTML, même échappement par défaut de React que partout
          ailleurs dans l'app) avec ses retours à la ligne conservés
          (white-space: pre-wrap). Le badge indique sa visibilité sur la
          confirmation, jamais son contenu propre (déjà affiché juste
          au-dessus). Le bouton d'édition vit désormais dans le volet
          d'actions à droite (aucune action dans une carte d'historique) ;
          les commandes boutique en ligne n'en ont de toute façon aucun,
          en pratique pas de commentaire possible (verrouillées en écriture
          par trg_verrouiller_commande_boutique_en_ligne). */}
      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.commentaireTitle")}
        </div>
        {commande.commentaire ? (
          <>
            <p style={{ fontSize: 13, whiteSpace: "pre-wrap", margin: "0 0 10px" }}>{commande.commentaire}</p>
            <span className={`sb-badge ${commande.commentaire_visible ? "sb-badge-emerald" : "sb-badge-muted"}`} style={{ fontSize: 11 }}>
              {commande.commentaire_visible ? t("commandes.commentaireVisibleBadge") : t("commandes.commentaireNonVisibleBadge")}
            </span>
          </>
        ) : (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandes.aucunCommentaire")}</p>
        )}
      </div>

      {/* Acomptes — liste de consultation uniquement, sans aucun bouton
          d'action (voir plus haut) : "Ajouter un acompte" et "Solder la
          commande" vivent désormais dans le volet d'actions à droite,
          juste sous le récapitulatif. Le reste à payer reste affiché ici,
          purement informatif (pas un bouton), au plus près du détail des
          versements qui l'explique. */}
      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.acomptesTitle")}
        </div>

        {commande.paye_totalite ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandes.payeTotaliteAucunAcompte")}</p>
        ) : acomptes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandes.aucunAcompte")}</p>
        ) : (
          <table className="sb-table sb-table-cards" style={{ marginBottom: 14 }}>
            <thead>
              <tr>
                <th>{t("commandes.colAcompteDate")}</th>
                <th style={{ textAlign: "right" }}>{t("commandes.colAcompteMontant")}</th>
                <th>{t("commandes.colAcompteMode")}</th>
                <th>{t("commandes.colAcompteStatut")}</th>
              </tr>
            </thead>
            <tbody>
              {acomptes.map((a) => (
                <tr key={a.id}>
                  <td data-label={t("commandes.colAcompteDate")}>{new Date(a.date_versement).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("commandes.colAcompteMontant")}>
                    {fmt(a.montant)}
                  </td>
                  <td data-label={t("commandes.colAcompteMode")}>{a.mode_paiement === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}</td>
                  <td data-label={t("commandes.colAcompteStatut")}>
                    <span className={`sb-badge ${a.statut === "verse" ? "sb-badge-emerald" : "sb-badge-coral"}`}>
                      {a.statut === "verse" ? t("commandes.acompteStatutVerse") : t("commandes.acompteStatutRembourse")}
                    </span>
                    {a.statut === "rembourse" && a.rembourse_le && (
                      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 3 }}>
                        {t("commandes.acompteRembourseLe", { date: new Date(a.rembourse_le).toLocaleDateString(dateLocale(business?.langue)) })}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {aUnAcompte && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontWeight: 700,
              fontSize: 14,
              paddingTop: 10,
              borderTop: "1px dashed var(--line)",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <span>{t("commandes.resteAPayerLabel")}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <strong className="sb-mono" style={{ color: soldee ? "var(--emerald)" : "var(--coral)" }}>
                {fmt(resteAPayer)}
              </strong>
              {soldee && (
                <span className="sb-badge sb-badge-emerald" style={{ fontSize: 10.5 }}>
                  {t("commandes.commandeSoldee")}
                </span>
              )}
            </span>
          </div>
        )}
      </div>

      {retours.length > 0 && (
        <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
          <div className="sb-section-title" style={{ fontSize: 13 }}>
            {t("commandes.retoursTitle")}
          </div>
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("commandes.colRetourNumero")}</th>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("receipt.tableArticle")}</th>
                <th style={{ textAlign: "center" }}>{t("commandes.colQte")}</th>
                <th style={{ textAlign: "right" }}>{t("commandes.colSousTotal")}</th>
                <th>{t("commandes.colAcompteMode")}</th>
              </tr>
            </thead>
            <tbody>
              {retours.flatMap((r) =>
                (r.retour_lignes || []).map((rl) => (
                  <tr key={rl.commande_ligne_id + r.id}>
                    <td className="sb-mono" data-label={t("commandes.colRetourNumero")}>{r.numero}</td>
                    <td data-label={t("dashboard.colDate")}>{new Date(r.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td className="sb-nom-tronque" title={rl.articles?.nom ?? ""} data-label={t("receipt.tableArticle")}>
                      {rl.articles?.nom ? tronquerMilieuNom(rl.articles.nom) : "—"}
                    </td>
                    <td className="sb-mono" style={{ textAlign: "center" }} data-label={t("commandes.colQte")}>{rl.quantite}</td>
                    <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("commandes.colSousTotal")}>{fmt(rl.montant)}</td>
                    <td data-label={t("commandes.colAcompteMode")}>{r.mode_remboursement === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      </div>

      {receipt && <Receipt commande={receipt} business={business} onClose={() => setReceipt(null)} />}

    </div>
  );
}
