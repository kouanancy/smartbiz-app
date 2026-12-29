"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Banknote,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  Percent,
  Pencil,
  Printer,
  RotateCcw,
  TruckIcon,
} from "lucide-react";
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

// totalAcompteVerse()/resteAPayerArticles() viennent de lib/commandeRemise.js
// (remise comprise) — un seul calcul partagé avec app/(app)/commandes/[id]/
// acompte/page.js, Nouvelle commande et le reçu, jamais dupliqué.

// Mode de paiement repris pour l'acompte final de "Solder la commande" (qui
// n'en demande pas la saisie) : celui du dernier acompte déjà versé sur
// cette commande — il y en a toujours au moins un pour que ce choix du menu
// apparaisse (voir reserveeNonSoldee plus bas).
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

  // Menu « Actions » : un seul bouton remplace la pile de boutons
  // d'action (voir .sb-actions-menu/.sb-actions-bar dans globals.css).
  // actionEnCours protège contre le double clic sur une action qui
  // écrit en base (marquer livrée, solder, annuler) — la navigation
  // (Modifier, Confirmation, WhatsApp...) n'a pas besoin de cette garde.
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionEnCours, setActionEnCours] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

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
    // existe déjà via la disponibilité du choix dans le menu (voir
    // reserveeNonSoldee plus bas), répété ici en garde-fou direct.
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
    await chargerCommande();
  }

  async function annulerCommande() {
    const confirmed = window.confirm(t("commandes.confirmAnnuler"));
    if (!confirmed) return;
    const { error } = await supabase.from("commandes").update({ statut: "annulee" }).eq("id", commande.id);
    if (error) {
      window.alert(t("commandes.annulerError", { message: error.message }));
      return;
    }
    await chargerCommande();
  }

  // Encaisse le reste à payer en une seule action, sans saisie de montant
  // ni de mode de paiement (reprend celui du dernier acompte déjà versé,
  // voir dernierModeAcompte ci-dessus) : enregistre un dernier acompte pour
  // le reste exact (sauf s'il est déjà à 0), puis marque la commande soldée.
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

  // Protection contre le double clic (demandée pour le menu Actions) :
  // une seule exécution à la fois pour les actions qui écrivent en base.
  async function withGuard(fn) {
    if (actionEnCours) return;
    setActionEnCours(true);
    try {
      await fn();
    } finally {
      setActionEnCours(false);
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
  const soldee = commande.solde === true;
  const estBoutiqueEnLigne = commande.source === "boutique_en_ligne";

  const retours = commande.retours || [];
  const retourneParLigne = quantiteRetourneeParLigne(retours);
  const statutRetour = statutRetourCommande(commande, retourneParLigne);
  const auMoinsUnRetournable = commande.commande_lignes.some((l) => quantiteRetournable(l, retourneParLigne) > 0);
  const livree = commande.statut === "livree";

  // Une commande réservée (acompte versé, non encore soldée) a un menu
  // différent d'une commande simplement en attente : "Marquer livrée"
  // n'y figure pas (bloqué tant que le solde n'est pas réglé), remplacé
  // par "Ajouter un acompte"/"Solder la commande". Une fois soldée, elle
  // redevient une commande en attente ordinaire malgré le badge
  // "Réservée" toujours affiché dans l'en-tête (historique du versement).
  const reserveeNonSoldee = enAttente && aUnAcompte && !soldee;

  const lignesVendues = commande.commande_lignes.filter((l) => !l.offert);
  const lignesOffertes = commande.commande_lignes.filter((l) => l.offert);

  // Construction du menu Actions : un seul bouton, une liste ordonnée
  // selon le statut (action principale en premier, Annuler séparée et en
  // rouge, en bas). "Modifier la commande", "Ajouter/modifier une
  // remise" et "Ajouter/modifier un commentaire" rejoignent ce menu pour
  // toute commande en attente (réservée ou non) — ces trois actions
  // restaient sinon sans aucun point d'entrée dans la nouvelle page.
  const menuItems = [];
  if (!estBoutiqueEnLigne) {
    if (enAttente && !reserveeNonSoldee) {
      menuItems.push({ key: "livree", label: t("commandes.livre"), icon: TruckIcon, onClick: () => withGuard(marquerLivree) });
    }
    if (reserveeNonSoldee) {
      menuItems.push({ key: "acompte", label: t("commandes.ajouterAcompte"), icon: Banknote, onClick: () => router.push(`/commandes/${commande.id}/acompte`) });
      menuItems.push({
        key: "solder",
        label: solderSaving ? t("commandes.saving") : t("commandes.solderCommande"),
        icon: Banknote,
        onClick: () => withGuard(solderCommande),
        disabled: solderSaving,
      });
    }
    if (enAttente) {
      menuItems.push({ key: "modifier", label: t("commandes.modifier"), icon: Pencil, onClick: () => router.push(`/commandes/${commande.id}/modifier`) });
      menuItems.push({
        key: "remise",
        label: commande.remise_montant > 0 ? t("commandes.modifierRemise") : t("commandes.ajouterRemise"),
        icon: Percent,
        onClick: () => router.push(`/commandes/${commande.id}/remise`),
      });
      menuItems.push({
        key: "commentaire",
        label: commande.commentaire ? t("commandes.modifierCommentaire") : t("commandes.ajouterCommentaire"),
        icon: MessageSquare,
        onClick: () => router.push(`/commandes/${commande.id}/commentaire`),
      });
    }
  }
  if (livree && !estBoutiqueEnLigne && auMoinsUnRetournable) {
    menuItems.push({ key: "retour", label: t("commandes.retour"), icon: RotateCcw, onClick: () => router.push(`/commandes/${commande.id}/retour`) });
  }
  menuItems.push({ key: "confirmation", label: t("commandes.confirmation"), icon: Printer, onClick: reprint });
  if (commande.statut !== "annulee") {
    menuItems.push({ key: "whatsapp", label: t("receipt.whatsappBtn"), icon: MessageCircle, onClick: reprint });
  }
  if (enAttente && !estBoutiqueEnLigne) {
    menuItems.push({ key: "annuler", label: t("commandes.annuler"), icon: Ban, onClick: () => withGuard(annulerCommande), destructive: true });
  }

  return (
    <div className="sb-page-wide sb-page-with-actions-bar">
      <button className="sb-back-link" onClick={() => router.push("/commandes")}>
        <ArrowLeft size={15} /> {t("commandes.detailBackToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 18 }}>
        <div>
          <h1 className="sb-h1 sb-mono">{commande.numero}</h1>
          <p className="sb-sub">
            {commande.clients?.nom ?? "—"} · {new Date(commande.created_at).toLocaleDateString(dateLocale(business?.langue))}
          </p>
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
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.articlesTitle")}
        </div>
        {/* Deux marquages du même contenu (voir .sb-responsive-table-wrap/
            .sb-responsive-cards-wrap dans globals.css) : le tableau reste
            inchangé sur ordinateur ; sur téléphone, une ligne par article
            avec sa photo, son nom en titre, « qté × prix unitaire » en
            dessous et le sous-total à droite — une mise en forme que le
            tableau seul (colonnes séparées) ne permet pas de reproduire
            par simple CSS. */}
        <div className="sb-responsive-table-wrap">
          <table className="sb-table">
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
              {lignesVendues.map((l) => (
                <tr key={l.id}>
                  <td style={{ width: 44 }}>
                    {l.articles?.image_url ? (
                      <div className="sb-thumb-upload">
                        <img src={l.articles.image_url} alt="" />
                      </div>
                    ) : null}
                  </td>
                  <td className="sb-nom-tronque" title={l.articles?.nom ?? ""}>
                    {l.articles?.nom ? tronquerMilieuNom(l.articles.nom) : "—"}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }}>
                    {fmt(l.prix_vente)}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "center" }}>
                    {l.quantite} {uniteLabel(l.articles?.unite)}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }}>
                    {fmt(l.prix_vente * l.quantite)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sb-responsive-cards-wrap">
          {lignesVendues.map((l) => (
            <div key={l.id} className="sb-article-row">
              <div className="sb-article-photo">
                {l.articles?.image_url ? <img src={l.articles.image_url} alt="" /> : <ImageIcon size={18} />}
              </div>
              <div className="sb-article-row-body">
                <div className="sb-article-row-nom" title={l.articles?.nom ?? ""}>
                  {l.articles?.nom ? tronquerMilieuNom(l.articles.nom) : "—"}
                </div>
                <div className="sb-article-row-meta">
                  {l.quantite} {uniteLabel(l.articles?.unite)} × {fmt(l.prix_vente)}
                </div>
              </div>
              <div className="sb-article-row-right">
                <span className="sb-article-row-value">{fmt(l.prix_vente * l.quantite)}</span>
              </div>
            </div>
          ))}
        </div>

      {/* Cadeaux offerts — sous-section de la même carte « Articles »
          (jamais une carte à part : un simple filet les sépare, comme
          Remise/Commentaire plus bas) : aucun prix ni sous-total facturé,
          seul le coût de revient intéresse ici (déjà retiré de la marge
          réelle dans commande.marge, calculé côté base). */}
      {lignesOffertes.length > 0 && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          <div className="sb-section-title" style={{ fontSize: 13 }}>
            {t("commandes.cadeauxOffertsTitle")}
          </div>
          <div className="sb-responsive-table-wrap">
            <table className="sb-table">
              <thead>
                <tr>
                  <th></th>
                  <th>{t("receipt.tableArticle")}</th>
                  <th style={{ textAlign: "center" }}>{t("commandes.colQte")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandes.colCoutRevient")}</th>
                </tr>
              </thead>
              <tbody>
                {lignesOffertes.map((l) => (
                  <tr key={l.id}>
                    <td style={{ width: 44 }}>
                      {l.articles?.image_url ? (
                        <div className="sb-thumb-upload">
                          <img src={l.articles.image_url} alt="" />
                        </div>
                      ) : null}
                    </td>
                    <td className="sb-nom-tronque" title={l.articles?.nom ?? ""}>
                      {l.articles?.nom ? tronquerMilieuNom(l.articles.nom) : "—"}
                    </td>
                    <td className="sb-mono" style={{ textAlign: "center" }}>
                      {l.quantite} {uniteLabel(l.articles?.unite)}
                    </td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>
                      {fmt((l.prix_achat + (l.frais_annexes || 0)) * l.quantite)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sb-responsive-cards-wrap">
            {lignesOffertes.map((l) => (
              <div key={l.id} className="sb-article-row">
                <div className="sb-article-photo sb-article-photo-sm">
                  {l.articles?.image_url ? <img src={l.articles.image_url} alt="" /> : <ImageIcon size={15} />}
                </div>
                <div className="sb-article-row-body">
                  <div className="sb-article-row-nom" title={l.articles?.nom ?? ""}>
                    {l.articles?.nom ? tronquerMilieuNom(l.articles.nom) : "—"}
                  </div>
                  <div className="sb-article-row-meta">
                    <span className="sb-badge sb-badge-amber" style={{ fontSize: 10 }}>{t("nouvelle.offert")}</span>
                    {l.quantite} {uniteLabel(l.articles?.unite)}
                  </div>
                </div>
                <div className="sb-article-row-right">
                  <span className="sb-article-row-value sb-article-row-value-sm">
                    {fmt((l.prix_achat + (l.frais_annexes || 0)) * l.quantite)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>

      {/* Livraison et paiement : coordonnées du client, mode de livraison
          et de paiement, puis l'historique des acomptes en simple liste
          de consultation (aucun bouton ici — "Ajouter un acompte"/
          "Solder la commande" vivent dans le menu Actions). */}
      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        {/* Ordinateur (inchangé) : deux blocs côte à côte, chacun son
            sous-titre. Téléphone : une seule carte « Cliente », une seule
            liste libellé/valeur (la livraison et ses frais éventuels
            tiennent sur une seule valeur) — deux rendus du même contenu,
            jamais une simple transformation CSS (voir .sb-only-desktop/
            .sb-only-mobile dans globals.css). */}
        <div className="sb-section-title sb-only-desktop" style={{ fontSize: 13 }}>
          {t("commandes.livraisonPaiementTitle")}
        </div>
        <div className="sb-info-grid sb-only-desktop">
          <div className="sb-info-grid-block">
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
          <div className="sb-info-grid-block">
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

        <div className="sb-section-title sb-only-mobile" style={{ fontSize: 13 }}>
          {t("commandes.clienteCardTitle")}
        </div>
        <div className="sb-info-grid-block sb-only-mobile">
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
            <span>{t("commandes.clienteLivraisonLabel")}</span>
            <strong>
              {commande.livraison_type === "livraison" ? commande.livraison_zone : t("receipt.recuperationBoutique")}
              {commande.livraison_frais > 0 ? ` · ${fmt(commande.livraison_frais)}` : ""}
            </strong>
          </div>
          <div>
            <span>{t("receipt.printPaiement")}</span>
            <strong>{commande.paiement_mode === "mobile_money" ? commande.paiement_operateur : t("receipt.paiementLivraison")}</strong>
          </div>
        </div>

        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          <div className="sb-section-title" style={{ fontSize: 12.5 }}>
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
      </div>

      {/* Remise et Commentaire : deux cartes séparées (ancienne
          configuration) plutôt que deux sous-parties d'une même carte. */}
      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.remiseTitle")}
        </div>
        {commande.remise_montant > 0 ? (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span style={{ color: "var(--muted)" }}>
              {commande.remise_type === "pourcentage"
                ? t("commandes.remiseLabelPourcentage", { valeur: commande.remise_valeur })
                : t("commandes.remiseLabel")}
            </span>
            <strong className="sb-mono" style={{ color: "var(--coral)" }}>− {fmt(commande.remise_montant)}</strong>
          </div>
        ) : (
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>{t("commandes.aucuneRemise")}</p>
        )}
      </div>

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
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>{t("commandes.aucunCommentaire")}</p>
        )}
      </div>

      {/* Récapitulatif + Actions : grid-row: 1 sur .sb-split-aside (voir
          globals.css) l'épingle en haut de la colonne droite sur
          ordinateur quelle que soit sa position dans le DOM — placé ici,
          avant les retours, pour que le récapitulatif précède les retours
          sur téléphone/tablette (ordre demandé), sans rien changer à
          l'ordinateur (seule la colonne 2 compte pour son rang). Le
          bouton Actions, lui, devient une barre fixe en bas d'écran (voir
          .sb-actions-bar), indépendante de cet ordre. */}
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

        {solderError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{solderError}</p>}

        <div className="sb-actions-bar">
          <div className="sb-actions-menu" ref={menuRef}>
            <button
              ref={triggerRef}
              className="sb-btn sb-btn-primary sb-actions-menu-trigger"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              disabled={actionEnCours}
            >
              {menuOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />} {t("commandes.actionsBtn")}
            </button>
            {menuOpen && (
              <div className="sb-actions-menu-dropdown" role="menu">
                {menuItems.map((item) => (
                  <button
                    key={item.key}
                    role="menuitem"
                    className={`sb-actions-menu-item${item.destructive ? " sb-actions-menu-item-destructive" : ""}`}
                    disabled={item.disabled}
                    onClick={() => {
                      setMenuOpen(false);
                      item.onClick();
                    }}
                  >
                    <item.icon size={15} /> {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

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
