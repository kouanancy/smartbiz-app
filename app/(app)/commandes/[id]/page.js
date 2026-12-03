"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Ban, Banknote, CheckCircle2, Pencil, Plus, Printer, RotateCcw, Trash2, TruckIcon, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { OPERATEURS_MOBILE_MONEY, MODES_PAIEMENT_ACOMPTE } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import { quantiteRetourneeParLigne, quantiteRetournable, statutRetourCommande } from "@/lib/retours";
import Receipt from "@/components/Receipt";
import ArticleSelect from "@/components/ArticleSelect";
import ClientSelect from "@/components/ClientSelect";
import ResumeCommandeTotaux from "@/components/ResumeCommandeTotaux";

const STATUT_BADGE_CLASS = {
  en_attente: "sb-badge-amber",
  livree: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

const COMMANDE_SELECT =
  "*, clients(nom, telephone, adresse, email), commande_lignes(id, article_id, quantite, prix_vente, prix_achat, frais_annexes, offert, articles(nom, unite, image_url)), commande_acomptes(id, montant, mode_paiement, date_versement, statut, created_at), retours(id, numero, created_at, montant, mode_remboursement, retour_lignes(commande_ligne_id, article_id, quantite, montant, articles(nom)))";

// Un acompte "remboursé" (uniquement après annulation de la commande, voir
// supabase-commande-acomptes-migration.sql) n'est jamais compté comme
// versé : il ne réduit plus le reste à payer et ne rend plus la commande
// "réservée".
function totalAcompteVerse(commande) {
  return (commande.commande_acomptes || []).filter((a) => a.statut === "verse").reduce((s, a) => s + a.montant, 0);
}

// Un acompte ne porte jamais sur les frais de livraison — toujours dus à
// la livraison, jamais avançables (voir README.md, section Acomptes) —
// donc ce reste à payer ne compte que le total des articles
// (commande.ca), jamais commande.ca + livraison_frais. commande.paye_totalite
// implique déjà l'absence de tout acompte (mutuellement exclusifs côté
// app, voir app/(app)/nouvelle/page.js) : reste toujours à 0 dans ce cas.
function resteAPayerArticles(commande) {
  if (commande.paye_totalite) return 0;
  return Math.max(0, commande.ca - totalAcompteVerse(commande));
}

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
  const [clients, setClients] = useState([]);
  const [articles, setArticles] = useState([]);
  const [zones, setZones] = useState([]);
  const [receipt, setReceipt] = useState(null);

  const [editing, setEditing] = useState(false);
  const [editClientId, setEditClientId] = useState("");
  const [editLignes, setEditLignes] = useState([]);
  const [editArticleSel, setEditArticleSel] = useState("");
  const [editQte, setEditQte] = useState(1);
  const [editTypeLivraison, setEditTypeLivraison] = useState("boutique");
  const [editZoneLivraison, setEditZoneLivraison] = useState("");
  const [editModePaiement, setEditModePaiement] = useState("livraison");
  const [editOperateur, setEditOperateur] = useState(OPERATEURS_MOBILE_MONEY[0]);
  const [editPayeTotalite, setEditPayeTotalite] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const [acompteOpen, setAcompteOpen] = useState(false);
  const [acompteMontant, setAcompteMontant] = useState("");
  const [acompteMode, setAcompteMode] = useState(MODES_PAIEMENT_ACOMPTE[0]);
  const [solderSaving, setSolderSaving] = useState(false);
  const [solderError, setSolderError] = useState("");
  const [acompteSaving, setAcompteSaving] = useState(false);
  const [acompteError, setAcompteError] = useState("");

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
  // paginée, qui ne connaît pas forcément cette commande) ; clients/
  // articles/zones ne servent qu'aux menus déroulants de la modale de
  // modification, chargés une seule fois par boutique comme avant sur la
  // page liste.
  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [, clientsRes, articlesRes, zonesRes] = await Promise.all([
        chargerCommande(),
        supabase.from("clients").select("*").eq("business_id", business.id).order("nom"),
        supabase.from("articles").select("*").eq("business_id", business.id).order("nom"),
        supabase.from("zones_livraison").select("*").eq("business_id", business.id).order("zone"),
      ]);
      if (!active) return;
      setClients(clientsRes.data || []);
      setArticles(articlesRes.data || []);
      setZones(zonesRes.data || []);
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargerCommande ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente pour ces mêmes valeurs
  }, [business?.id, params.id]);

  function reprint() {
    setReceipt({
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
      acompteVerse: totalAcompteVerse(commande),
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

  function ouvrirAcompte() {
    setAcompteMontant("");
    setAcompteMode(MODES_PAIEMENT_ACOMPTE[0]);
    setAcompteError("");
    setAcompteOpen(true);
  }

  async function validerAcompte() {
    const montant = Number(acompteMontant);
    if (!montant || montant <= 0) return;
    // Plafonné au reste à payer des ARTICLES uniquement, jamais les frais
    // de livraison (toujours dus à la livraison, jamais avançables par un
    // acompte) — voir resteAPayerArticles() plus haut. Un montant égal au
    // reste solde les articles, c'est le cas attendu, pas une erreur.
    if (montant > resteAPayerArticles(commande)) {
      setAcompteError(t("commandes.acompteMontantDepasseArticles", { montant: fmt(resteAPayerArticles(commande)) }));
      return;
    }
    setAcompteError("");
    setAcompteSaving(true);
    // Le trigger trg_verifier_stock_theorique_acompte (voir
    // supabase-commande-acomptes-migration.sql) refuse l'insertion si le
    // stock théorique d'un article de la commande est déjà négatif —
    // message d'erreur du trigger directement affiché, jamais recalculé
    // côté client pour ne pas dupliquer cette vérification. Le plafond sur
    // le total des articles, lui, est vérifié par trg_verifier_plafond_
    // acompte_articles (voir supabase-acomptes-plafond-articles-migration.sql),
    // en renfort de la vérification client ci-dessus.
    const { error } = await supabase.from("commande_acomptes").insert({
      commande_id: commande.id,
      business_id: business.id,
      montant,
      mode_paiement: acompteMode,
    });
    setAcompteSaving(false);
    if (error) {
      setAcompteError(t("commandes.acompteError", { message: error.message }));
      return;
    }
    setAcompteOpen(false);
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

  function ouvrirEdition() {
    setEditClientId(commande.client_id);
    // offert préservé tel quel depuis la ligne existante : la modale de
    // modification ne permet pas d'ajouter de nouveaux cadeaux (voir
    // addEditLigne, toujours offert: false) — seulement de ne pas perdre
    // le statut d'un cadeau déjà présent quand la commande est modifiée
    // pour une autre raison (livraison, paiement, quantité d'un autre
    // article...).
    setEditLignes(commande.commande_lignes.map((l) => ({ articleId: l.article_id, quantite: l.quantite, offert: l.offert })));
    setEditArticleSel("");
    setEditQte(1);
    setEditTypeLivraison(commande.livraison_type);
    setEditZoneLivraison(commande.livraison_zone || zones[0]?.zone || "");
    setEditModePaiement(commande.paiement_mode);
    setEditOperateur(commande.paiement_operateur || OPERATEURS_MOBILE_MONEY[0]);
    setEditPayeTotalite(commande.paye_totalite || false);
    setEditError("");
    setEditing(true);
  }

  function stockDispoEdition(articleId) {
    const art = articles.find((a) => a.id === articleId);
    if (!art) return 0;
    const dejaDansForm = editLignes.filter((l) => l.articleId === articleId).reduce((s, l) => s + l.quantite, 0);
    return art.stock - dejaDansForm;
  }

  // Fusionne uniquement avec une ligne déjà "vendue" existante — jamais
  // avec une ligne "offerte" préservée (voir ouvrirEdition) : rallonger
  // la quantité d'un cadeau via ce simple champ d'ajout le transformerait
  // silencieusement en vente partielle, jamais voulu ici (cette modale
  // n'offre aucun moyen d'ajouter un nouveau cadeau, seulement de ne pas
  // perdre ceux déjà présents).
  function addEditLigne() {
    if (!editArticleSel || editQte < 1 || editQte > stockDispoEdition(editArticleSel)) return;
    setEditLignes((prev) => {
      const existe = prev.find((l) => l.articleId === editArticleSel && !l.offert);
      if (existe) return prev.map((l) => (l === existe ? { ...l, quantite: l.quantite + editQte } : l));
      return [...prev, { articleId: editArticleSel, quantite: editQte, offert: false }];
    });
    setEditQte(1);
  }

  function removeEditLigne(articleId) {
    setEditLignes((prev) => prev.filter((l) => l.articleId !== articleId));
  }

  // Uniquement pour proposer un NOUVEL article à ajouter (ArticleSelect
  // plus bas) : les lignes déjà présentes dans la commande, elles,
  // continuent de résoudre leur prix via `articles` au complet, jamais
  // ce sous-ensemble — un article désactivé ou sans prix de vente défini
  // depuis la création de cette commande ne doit jamais faire disparaître
  // son prix déjà figuré sur une ligne existante.
  const articlesVendables = articles.filter((a) => a.actif !== false && a.prix_vente != null);

  const editFraisLivraison =
    editTypeLivraison === "livraison" ? zones.find((z) => z.zone === editZoneLivraison)?.frais || 0 : 0;
  const editTotalCa = editLignes.reduce((s, l) => {
    const art = articles.find((a) => a.id === l.articleId);
    if (!art) return s;
    return s + (l.offert ? 0 : art.prix_vente) * l.quantite;
  }, 0);
  const editTotalMarge = editLignes.reduce((s, l) => {
    const art = articles.find((a) => a.id === l.articleId);
    if (!art) return s;
    const prixVente = l.offert ? 0 : art.prix_vente;
    return s + (prixVente - art.prix_achat - (art.frais_annexes || 0)) * l.quantite;
  }, 0);
  async function validerEdition() {
    if (editLignes.length === 0 || !editClientId) {
      setEditError(t("commandes.editRequireClientArticle"));
      return;
    }
    const fullLignes = editLignes.map((l) => {
      const art = articles.find((a) => a.id === l.articleId);
      return {
        articleId: l.articleId,
        quantite: l.quantite,
        // Toujours 0 pour une ligne offerte, jamais le prix catalogue —
        // même principe qu'à la création (voir app/(app)/nouvelle/page.js).
        prix_vente: l.offert ? 0 : art.prix_vente,
        prix_achat: art.prix_achat,
        frais_annexes: art.frais_annexes || 0,
        offert: l.offert,
      };
    });
    const ca = fullLignes.reduce((s, l) => s + l.prix_vente * l.quantite, 0);
    const marge = fullLignes.reduce((s, l) => s + (l.prix_vente - l.prix_achat - l.frais_annexes) * l.quantite, 0);
    const acompteExistant = totalAcompteVerse(commande) > 0;

    // Le total des articles ne peut pas devenir inférieur aux acomptes
    // déjà versés — sinon le reste à payer deviendrait négatif, ce que
    // resteAPayerArticles() masque déjà (Math.max(0, ...)) sans jamais
    // prévenir que le total a été réduit en dessous de ce qui est déjà
    // encaissé. Les frais de livraison n'entrent jamais dans cette
    // comparaison : un acompte ne porte jamais dessus.
    if (acompteExistant && ca < totalAcompteVerse(commande)) {
      setEditError(t("commandes.editTotalInferieurAcomptesError"));
      return;
    }

    setEditError("");
    setEditSaving(true);
    try {
      const updatePayload = {
        client_id: editClientId,
        ca,
        marge,
        livraison_type: editTypeLivraison,
        livraison_zone: editTypeLivraison === "livraison" ? editZoneLivraison : null,
        livraison_frais: editFraisLivraison,
      };
      // Paiement et "payé en totalité" ne se modifient que pour une
      // commande sans acompte — une fois un acompte engagé, seuls
      // Ajouter un acompte/Solder la commande (hors de cette modale)
      // font évoluer ce qui est dû (voir le rendu, section Paiement
      // masquée dans ce cas).
      if (!acompteExistant) {
        updatePayload.paiement_mode = editModePaiement;
        updatePayload.paiement_operateur = editModePaiement === "mobile_money" ? editOperateur : null;
        updatePayload.paye_totalite = editPayeTotalite;
      }
      const { error: commandeError } = await supabase.from("commandes").update(updatePayload).eq("id", commande.id);
      if (commandeError) throw commandeError;

      const { error: deleteError } = await supabase.from("commande_lignes").delete().eq("commande_id", commande.id);
      if (deleteError) throw deleteError;

      const { error: insertError } = await supabase.from("commande_lignes").insert(
        fullLignes.map((l) => ({
          commande_id: commande.id,
          article_id: l.articleId,
          quantite: l.quantite,
          prix_vente: l.prix_vente,
          prix_achat: l.prix_achat,
          frais_annexes: l.frais_annexes,
          offert: l.offert,
        }))
      );
      if (insertError) throw insertError;

      await chargerCommande();
      setEditing(false);
    } catch (err) {
      setEditError(err.message || t("commandes.editGenericError"));
    } finally {
      setEditSaving(false);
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
  const acomptes = commande.commande_acomptes || [];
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
    <div>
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

      {estBoutiqueEnLigne && (
        <div className="sb-card" style={{ marginBottom: 16, borderLeft: "3px solid var(--accent)" }}>
          <p style={{ fontSize: 13, margin: 0 }}>
            {t("commandes.boutiqueEnLigneInfo", { reference: commande.reference_externe })}
          </p>
        </div>
      )}

      <div className="sb-card" style={{ marginBottom: 16 }}>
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

      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>
          {t("commandes.articlesTitle")}
        </div>
        <div className="sb-table-scroll">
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
              {commande.commande_lignes.map((l) => (
                <tr key={l.id}>
                  <td style={{ width: 44 }}>
                    {l.articles?.image_url ? (
                      <div className="sb-thumb-upload">
                        <img src={l.articles.image_url} alt="" />
                      </div>
                    ) : null}
                  </td>
                  <td>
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
      </div>

      <div className="sb-card">
        <ResumeCommandeTotaux
          t={t}
          fmt={fmt}
          totalArticles={commande.ca}
          fraisLivraison={commande.livraison_frais || 0}
          dejaPaye={commande.paye_totalite}
          margeReelle={commande.marge}
        />
      </div>

      <div className="sb-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div className="sb-section-title" style={{ margin: 0, fontSize: 13 }}>
            {t("commandes.acomptesTitle")}
          </div>
          {enAttente && !commande.paye_totalite && !soldee && !estBoutiqueEnLigne && (
            <button className="sb-btn sb-btn-primary" onClick={ouvrirAcompte}>
              <Banknote size={14} /> {t("commandes.ajouterAcompte")}
            </button>
          )}
        </div>

        {commande.paye_totalite ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandes.payeTotaliteAucunAcompte")}</p>
        ) : acomptes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandes.aucunAcompte")}</p>
        ) : (
          <div className="sb-table-scroll" style={{ marginBottom: 14 }}>
            <table className="sb-table">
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
                    <td>{new Date(a.date_versement).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>
                      {fmt(a.montant)}
                    </td>
                    <td>{a.mode_paiement === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}</td>
                    <td>
                      <span className={`sb-badge ${a.statut === "verse" ? "sb-badge-emerald" : "sb-badge-coral"}`}>
                        {a.statut === "verse" ? t("commandes.acompteStatutVerse") : t("commandes.acompteStatutRembourse")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
              {soldee ? (
                <span className="sb-badge sb-badge-emerald" style={{ fontSize: 10.5 }}>
                  {t("commandes.commandeSoldee")}
                </span>
              ) : (
                enAttente && !estBoutiqueEnLigne && (
                  <button className="sb-btn sb-btn-emerald" style={{ fontSize: 12.5, padding: "6px 10px" }} onClick={solderCommande} disabled={solderSaving}>
                    <Banknote size={13} /> {solderSaving ? t("commandes.saving") : t("commandes.solderCommande")}
                  </button>
                )
              )}
            </span>
          </div>
        )}
        {solderError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "10px 0 0" }}>{solderError}</p>}
      </div>

      {retours.length > 0 && (
        <div className="sb-card" style={{ marginBottom: 16 }}>
          <div className="sb-section-title" style={{ fontSize: 13 }}>
            {t("commandes.retoursTitle")}
          </div>
          <div className="sb-table-scroll">
            <table className="sb-table">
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
                      <td className="sb-mono">{r.numero}</td>
                      <td>{new Date(r.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                      <td className="sb-nom-tronque" title={rl.articles?.nom ?? ""}>
                        {rl.articles?.nom ? tronquerMilieuNom(rl.articles.nom) : "—"}
                      </td>
                      <td className="sb-mono" style={{ textAlign: "center" }}>{rl.quantite}</td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(rl.montant)}</td>
                      <td>{r.mode_remboursement === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="sb-detail-actions">
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-emerald" onClick={marquerLivree} disabled={aUnAcompte && !soldee}>
            <TruckIcon size={15} /> {t("commandes.livre")}
          </button>
        )}
        {/* Même emplacement que le bouton Livré ci-dessus (jamais affichés
            ensemble : une commande est soit en attente de livraison, soit
            déjà livrée) — n'apparaît que pour une commande livrée qui a
            encore au moins un article retournable (lib/retours.js). Une
            commande boutique en ligne reste en lecture seule ici, par le
            même principe que Livré/Modifier/Annuler ci-dessus : son
            remboursement éventuel se coordonne depuis le site. */}
        {livree && !estBoutiqueEnLigne && auMoinsUnRetournable && (
          <button className="sb-btn sb-btn-ghost" style={{ color: "var(--coral)" }} onClick={() => router.push(`/commandes/${commande.id}/retour`)}>
            <RotateCcw size={15} /> {t("commandes.retour")}
          </button>
        )}
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" onClick={ouvrirEdition}>
            <Pencil size={15} /> {t("commandes.modifier")}
          </button>
        )}
        <button className="sb-btn sb-btn-ghost" onClick={reprint}>
          <Printer size={15} /> {t("commandes.imprimerPdf")}
        </button>
        {enAttente && !estBoutiqueEnLigne && (
          <button className="sb-btn sb-btn-ghost" style={{ color: "var(--coral)" }} onClick={annulerCommande}>
            <Ban size={15} /> {t("commandes.annuler")}
          </button>
        )}
      </div>
      {enAttente && aUnAcompte && !soldee && (
        <p style={{ fontSize: 12.5, color: "var(--coral)", marginTop: 8 }}>
          {t("commandes.livraisonBloqueeAcompte", { montant: fmt(resteAPayer) })}
        </p>
      )}

      {receipt && <Receipt commande={receipt} business={business} onClose={() => setReceipt(null)} />}

      {acompteOpen && (
        <div className="sb-modal-overlay" onClick={() => setAcompteOpen(false)}>
          <div className="sb-card" style={{ width: 380, maxWidth: "95vw" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div className="sb-section-title" style={{ margin: 0 }}>
                {t("commandes.ajouterAcompte")}
              </div>
              <button onClick={() => setAcompteOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={16} />
              </button>
            </div>

            <div className="sb-field" style={{ marginBottom: 14 }}>
              <label>{t("commandes.acompteMontantLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={1}
                max={resteAPayerArticles(commande)}
                value={acompteMontant}
                onChange={(e) => setAcompteMontant(e.target.value)}
              />
              <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>
                {t("commandes.acompteMontantHint", { montant: fmt(resteAPayerArticles(commande)) })}
              </p>
            </div>
            <div className="sb-field" style={{ marginBottom: 16 }}>
              <label>{t("commandes.acompteModePaiementLabel")}</label>
              <select className="sb-input" value={acompteMode} onChange={(e) => setAcompteMode(e.target.value)}>
                {MODES_PAIEMENT_ACOMPTE.map((m) => (
                  <option key={m} value={m}>
                    {m === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}
                  </option>
                ))}
              </select>
            </div>

            {acompteError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{acompteError}</p>}

            <button
              className="sb-btn sb-btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={validerAcompte}
              disabled={acompteSaving || !acompteMontant || Number(acompteMontant) <= 0 || Number(acompteMontant) > resteAPayerArticles(commande)}
            >
              <Banknote size={14} /> {acompteSaving ? t("commandes.saving") : t("commandes.enregistrerAcompte")}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="sb-modal-overlay" onClick={() => setEditing(false)}>
          <div
            className="sb-card"
            style={{ width: 520, maxWidth: "95vw", maxHeight: "88vh", overflowY: "auto", background: "var(--card)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div className="sb-section-title" style={{ margin: 0 }}>
                {t("commandes.editModalTitle", { numero: commande.numero })}
              </div>
              <button onClick={() => setEditing(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={16} />
              </button>
            </div>

            <div className="sb-field" style={{ marginBottom: 16 }}>
              <label>{t("commandes.clienteLabel")}</label>
              <ClientSelect
                clients={clients}
                value={editClientId}
                onChange={setEditClientId}
                placeholder={t("nouvelle.selectCliente")}
                emptyLabel={t("nouvelle.aucuneClienteTrouvee")}
                changerLabel={t("nouvelle.changerCliente")}
              />
            </div>

            <div className="sb-section-title" style={{ fontSize: 13 }}>
              {t("commandes.articlesTitle")}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="sb-field" style={{ flex: 2, minWidth: 160 }}>
                <label>{t("commandes.articleLabel")}</label>
                <ArticleSelect
                  articles={articlesVendables}
                  value={editArticleSel}
                  onChange={setEditArticleSel}
                  isDisabled={(a) => stockDispoEdition(a.id) < 1}
                  placeholder={t("commandes.selectArticle")}
                  emptyLabel={t("common.aucunResultatArticle")}
                  getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)} — ${fmt(a.prix_vente)} ${t("commandes.dispoSuffix", { n: stockDispoEdition(a.id), unite: uniteLabel(a.unite) })}`}
                />
              </div>
              <div className="sb-field" style={{ flex: 0.5, minWidth: 70 }}>
                <label>{t("commandes.quantiteLabel")}</label>
                <input
                  className="sb-input"
                  type="number"
                  min={1}
                  max={editArticleSel ? stockDispoEdition(editArticleSel) : undefined}
                  value={editQte}
                  onChange={(e) => setEditQte(Number(e.target.value))}
                />
              </div>
              <button
                className="sb-btn sb-btn-primary"
                onClick={addEditLigne}
                disabled={!editArticleSel || stockDispoEdition(editArticleSel) < 1}
              >
                <Plus size={14} /> {t("commandes.ajouter")}
              </button>
            </div>

            {editLignes.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>{t("commandes.aucunArticle")}</p>
            ) : (
              <div className="sb-table-scroll" style={{ marginBottom: 16 }}>
                <table className="sb-table">
                  <thead>
                    <tr>
                      <th>{t("commandes.articleLabel")}</th>
                      <th style={{ textAlign: "right" }}>{t("commandes.colQte")}</th>
                      <th style={{ textAlign: "right" }}>{t("commandes.colSousTotal")}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {editLignes.map((l, i) => {
                      const art = articles.find((a) => a.id === l.articleId);
                      return (
                        <tr key={i}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span className="sb-nom-tronque" title={art?.nom ?? ""} style={{ flex: 1, minWidth: 0 }}>
                                {art?.nom ? tronquerMilieuNom(art.nom) : "—"}
                              </span>
                              {l.offert && (
                                <span className="sb-badge sb-badge-amber" style={{ fontSize: 11, flexShrink: 0 }}>
                                  🎁 {t("receipt.cadeauOffertBadge")}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="sb-mono" style={{ textAlign: "right" }}>
                            {l.quantite} {uniteLabel(art?.unite)}
                          </td>
                          <td className="sb-mono" style={{ textAlign: "right" }}>{fmt((l.offert ? 0 : art?.prix_vente || 0) * l.quantite)}</td>
                          <td>
                            <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => removeEditLigne(l.articleId)}>
                              <Trash2 size={12} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="sb-section-title" style={{ fontSize: 13 }}>
              {t("commandes.livraisonTitle")}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <button
                className={`sb-btn ${editTypeLivraison === "boutique" ? "sb-btn-primary" : "sb-btn-ghost"}`}
                onClick={() => setEditTypeLivraison("boutique")}
              >
                {t("commandes.recuperationBoutique")}
              </button>
              <button
                className={`sb-btn ${editTypeLivraison === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`}
                onClick={() => setEditTypeLivraison("livraison")}
                disabled={zones.length === 0}
              >
                {t("commandes.livraison")}
              </button>
            </div>
            {editTypeLivraison === "livraison" && (
              <div className="sb-field" style={{ marginBottom: 16 }}>
                <label>{t("commandes.zoneLivraisonLabel")}</label>
                <select className="sb-input" value={editZoneLivraison} onChange={(e) => setEditZoneLivraison(e.target.value)}>
                  {zones.map((z) => (
                    <option key={z.id} value={z.zone}>
                      {z.zone} — {fmt(z.frais)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Masquée dès que la commande a déjà un acompte : son paiement
                n'évolue plus que via Ajouter un acompte/Solder la commande
                (hors de cette modale) — jamais en rebasculant paiement_mode
                ou payé en totalité, qui n'ont alors plus de sens. */}
            {totalAcompteVerse(commande) === 0 && (
              <>
                <div className="sb-section-title" style={{ fontSize: 13 }}>
                  {t("commandes.paiementTitle")}
                </div>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <button
                    className={`sb-btn ${editModePaiement === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`}
                    onClick={() => setEditModePaiement("livraison")}
                  >
                    {t("commandes.paiementLivraison")}
                  </button>
                  <button
                    className={`sb-btn ${editModePaiement === "mobile_money" ? "sb-btn-primary" : "sb-btn-ghost"}`}
                    onClick={() => setEditModePaiement("mobile_money")}
                  >
                    {t("commandes.mobileMoney")}
                  </button>
                </div>
                {editModePaiement === "mobile_money" && (
                  <div className="sb-field" style={{ marginBottom: 14 }}>
                    <label>{t("commandes.operateurLabel")}</label>
                    <select className="sb-input" value={editOperateur} onChange={(e) => setEditOperateur(e.target.value)}>
                      {OPERATEURS_MOBILE_MONEY.map((op) => (
                        <option key={op} value={op}>
                          {op}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 16, cursor: "pointer" }}>
                  <input type="checkbox" checked={editPayeTotalite} onChange={(e) => setEditPayeTotalite(e.target.checked)} />
                  {t("commandes.payeTotaliteLabel")}
                </label>
              </>
            )}

            <div style={{ marginBottom: 16 }}>
              <ResumeCommandeTotaux
                t={t}
                fmt={fmt}
                totalArticles={editTotalCa}
                fraisLivraison={editFraisLivraison}
                dejaPaye={totalAcompteVerse(commande) === 0 && editPayeTotalite}
                margeReelle={editTotalMarge}
                toujoursAfficherFraisLivraison
              />
            </div>

            {editError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{editError}</p>}

            <button
              className="sb-btn sb-btn-emerald"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={validerEdition}
              disabled={editSaving || editLignes.length === 0 || !editClientId}
            >
              <CheckCircle2 size={14} /> {editSaving ? t("commandes.saving") : t("commandes.saveEdits")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
