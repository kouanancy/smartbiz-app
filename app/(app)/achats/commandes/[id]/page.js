"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { ArrowLeft, Banknote, CheckCircle2, Download, Plus, RotateCcw, Trash2, TruckIcon, X, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { UNITES } from "@/lib/constants";
import PrintPreviewModal from "@/components/PrintPreviewModal";
import ArticleSelect from "@/components/ArticleSelect";
import ArticleDuplicateSuggestions from "@/components/ArticleDuplicateSuggestions";
import ClearableInput from "@/components/ClearableInput";
import ImageUploadField from "@/components/ImageUploadField";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

const STATUT_BADGE_CLASS = {
  brouillon: "sb-badge-amber",
  commandee: "sb-badge-amber",
  partiellement_recue: "sb-badge-amber",
  recue: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};
const MODIFIABLE = ["brouillon", "commandee", "partiellement_recue"];
const LONGUEUR_NOM_IMPRESSION = 40;

const LIGNE_VIDE = { mode: "existant", articleId: "", nom: "", categorieId: "", unite: "unite", imageUrl: "", quantite: "1", coutUnitaire: "" };
const PAIEMENT_VIDE = { montant: "", mode: "especes", type: "marchandise", note: "" };

function totalCommande(commande, lignes) {
  return lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + (commande?.frais_annexes_prevus || 0);
}

function payeNet(paiements) {
  return paiements.reduce((s, p) => s + (p.sens === "entree" ? -p.montant : p.montant), 0);
}

export default function CommandeFournisseurDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);

  const [commande, setCommande] = useState(undefined);
  const [lignes, setLignes] = useState([]);
  const [paiements, setPaiements] = useState([]);
  const [articles, setArticles] = useState([]);
  const [tousLesArticles, setTousLesArticles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [caisseSoldes, setCaisseSoldes] = useState(null);
  const [platformLogo, setPlatformLogo] = useState("");

  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [ligneForm, setLigneForm] = useState(LIGNE_VIDE);
  const [ligneError, setLigneError] = useState("");

  const [actionError, setActionError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const printRef = useRef(null);

  const [paiementOuvert, setPaiementOuvert] = useState(false);
  const [paiementForm, setPaiementForm] = useState(PAIEMENT_VIDE);
  const [paiementError, setPaiementError] = useState("");
  const [paiementSaving, setPaiementSaving] = useState(false);
  const [prelevementPropose, setPrelevementPropose] = useState(null); // { manque } une fois le fonds insuffisant détecté
  const [paiementCle, setPaiementCle] = useState("");

  const [remboursementOuvert, setRemboursementOuvert] = useState(false);
  const [remboursementMontant, setRemboursementMontant] = useState("");
  const [remboursementNote, setRemboursementNote] = useState("");
  const [remboursementError, setRemboursementError] = useState("");
  const [remboursementCle, setRemboursementCle] = useState("");

  async function charger() {
    const { data: cmd } = await supabase
      .from("commandes_fournisseurs")
      .select("*, fournisseurs(nom, telephone, pays)")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle();
    setCommande(cmd || null);
    if (!cmd) return;
    const [lignesRes, paiementsRes, caisseRes] = await Promise.all([
      supabase.from("commande_fournisseur_lignes").select("*, articles(nom, code, unite, image_url)").eq("commande_fournisseur_id", cmd.id).order("created_at", { ascending: true }),
      supabase.from("commande_fournisseur_paiements").select("*").eq("commande_fournisseur_id", cmd.id).order("created_at", { ascending: false }),
      supabase.from("caisse_soldes").select("fonds_roulement, marge_disponible").eq("business_id", business.id).maybeSingle(),
    ]);
    setLignes(lignesRes.data || []);
    setPaiements(paiementsRes.data || []);
    setCaisseSoldes(caisseRes.data || { fonds_roulement: 0, marge_disponible: 0 });
  }

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      await charger();
      const [articlesRes, tousArticlesRes, categoriesRes, logoRes] = await Promise.all([
        supabase.from("articles").select("id, nom, code, unite, image_url").eq("business_id", business.id).eq("actif", true).order("nom"),
        supabase.from("articles").select("id, nom, code, unite, image_url, stock, actif").eq("business_id", business.id).order("nom"),
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
        supabase.from("parametres_globaux").select("logo_url").limit(1).maybeSingle(),
      ]);
      if (!active) return;
      setArticles(articlesRes.data || []);
      setTousLesArticles(tousArticlesRes.data || []);
      setCategories(categoriesRes.data || []);
      setPlatformLogo(logoRes.data?.logo_url || "");
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- charger() ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente
  }, [business?.id, params.id]);

  const modifiable = commande && MODIFIABLE.includes(commande.statut);
  const nomLigne = (l) => l.articles?.nom || l.nom_nouvel_article || "—";
  const uniteLigne = (l) => l.articles?.unite || l.unite;
  const total = commande ? totalCommande(commande, lignes) : 0;
  const paye = payeNet(paiements);
  const resteDu = Math.max(0, total - paye);

  function ouvrirAjoutLigne() {
    setLigneForm(LIGNE_VIDE);
    setLigneError("");
    setAjoutOuvert(true);
  }

  async function ajouterLigne() {
    const qte = Number(ligneForm.quantite);
    const cout = Number(ligneForm.coutUnitaire) || 0;
    if (!qte || qte <= 0) {
      setLigneError(t("achats.quantiteInvalideError"));
      return;
    }
    if (ligneForm.mode === "existant" && !ligneForm.articleId) {
      setLigneError(t("achats.articleRequisError"));
      return;
    }
    if (ligneForm.mode === "nouveau" && !ligneForm.nom.trim()) {
      setLigneError(t("achats.nomNouvelArticleRequiredError"));
      return;
    }
    const payload = { commande_fournisseur_id: commande.id, quantite_commandee: qte, cout_unitaire_prevu: cout };
    if (ligneForm.mode === "existant") {
      payload.article_id = ligneForm.articleId;
    } else {
      payload.nom_nouvel_article = ligneForm.nom.trim();
      payload.categorie_id = ligneForm.categorieId || null;
      payload.unite = ligneForm.unite || "unite";
      payload.image_url = ligneForm.imageUrl || null;
    }
    const { error } = await supabase.from("commande_fournisseur_lignes").insert(payload);
    if (error) {
      setLigneError(error.message);
      return;
    }
    setAjoutOuvert(false);
    charger();
  }

  async function supprimerLigne(ligne) {
    const { error } = await supabase.from("commande_fournisseur_lignes").delete().eq("id", ligne.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    charger();
  }

  async function majFraisPrevus(valeur) {
    await supabase.from("commandes_fournisseurs").update({ frais_annexes_prevus: Number(valeur) || 0 }).eq("id", commande.id);
    charger();
  }

  async function marquerCommandee() {
    const { error } = await supabase.from("commandes_fournisseurs").update({ statut: "commandee", commandee_at: new Date().toISOString() }).eq("id", commande.id);
    if (error) setActionError(error.message);
    else charger();
  }

  async function annuler() {
    if (!window.confirm(t("commandesFournisseurs.confirmAnnuler"))) return;
    const { error } = await supabase.from("commandes_fournisseurs").update({ statut: "annulee", cancelled_at: new Date().toISOString() }).eq("id", commande.id);
    if (error) setActionError(error.message);
    else charger();
  }

  async function supprimerBrouillon() {
    if (!window.confirm(t("commandesFournisseurs.confirmSupprimerBrouillon"))) return;
    const { error } = await supabase.from("commandes_fournisseurs").delete().eq("id", commande.id);
    if (error) window.alert(error.message);
    else router.push("/achats/commandes");
  }

  function ouvrirPaiement() {
    setPaiementForm(PAIEMENT_VIDE);
    setPaiementError("");
    setPrelevementPropose(null);
    setPaiementCle(crypto.randomUUID());
    setPaiementOuvert(true);
  }

  // Avant de refuser : si le fonds de roulement seul ne couvre pas le
  // montant, propose de prélever exactement le manque sur la marge
  // disponible plutôt que d'échouer directement (demande explicite).
  async function validerPaiement(prelevementMarge) {
    const montant = Number(paiementForm.montant);
    if (!montant || montant <= 0) return;
    if (montant > resteDu) {
      setPaiementError(t("commandesFournisseurs.paiementDepasseResteDu", { montant: fmt(resteDu) }));
      return;
    }
    if (prelevementMarge === undefined) {
      const manque = Math.max(0, montant - (caisseSoldes?.fonds_roulement || 0));
      if (manque > 0) {
        setPrelevementPropose({ manque });
        return;
      }
    }
    setPaiementError("");
    setPaiementSaving(true);
    const { error } = await supabase.rpc("enregistrer_paiement_fournisseur", {
      p_commande_fournisseur_id: commande.id,
      p_montant: montant,
      p_mode_paiement: paiementForm.mode,
      p_type_paiement: paiementForm.type,
      p_prelevement_marge: prelevementMarge || 0,
      p_note: paiementForm.note || null,
      p_cle_idempotence: paiementCle,
    });
    setPaiementSaving(false);
    if (error) {
      setPaiementError(error.message);
      return;
    }
    setPaiementOuvert(false);
    charger();
  }

  function ouvrirRemboursement() {
    setRemboursementMontant("");
    setRemboursementNote("");
    setRemboursementError("");
    setRemboursementCle(crypto.randomUUID());
    setRemboursementOuvert(true);
  }

  async function validerRemboursement() {
    const montant = Number(remboursementMontant);
    if (!montant || montant <= 0) return;
    setRemboursementError("");
    const { error } = await supabase.rpc("rembourser_paiement_fournisseur", {
      p_commande_fournisseur_id: commande.id,
      p_montant: montant,
      p_note: remboursementNote || null,
      p_cle_idempotence: remboursementCle,
    });
    if (error) {
      setRemboursementError(error.message);
      return;
    }
    setRemboursementOuvert(false);
    charger();
  }

  function getElementImpression() {
    const el = printRef.current;
    el?.classList.add("sb-pdf-export-capture");
    return el;
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/achats/commandes")}>
          <ArrowLeft size={15} /> {t("commandesFournisseurs.backToList")}
        </button>
        <p className="sb-sub">{t("commandesFournisseurs.notFound")}</p>
      </div>
    );
  }

  return (
    <div>
      <button className="sb-back-link" onClick={() => router.push("/achats/commandes")}>
        <ArrowLeft size={15} /> {t("commandesFournisseurs.backToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1 sb-mono">{commande.numero}</h1>
          <p className="sb-sub">{commande.fournisseurs?.nom} · {new Date(commande.date_commande).toLocaleDateString(dateLocale(business?.langue))}</p>
        </div>
        <span className={`sb-badge ${STATUT_BADGE_CLASS[commande.statut]}`} style={{ fontSize: 13, padding: "6px 12px" }}>
          {t(`commandesFournisseurs.statut.${commande.statut}`)}
        </span>
      </div>

      <div className="sb-card" style={{ marginTop: 14, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("achats.colLignes")}</div>
          {modifiable && (
            <button className="sb-btn sb-btn-primary" onClick={ouvrirAjoutLigne}>
              <Plus size={14} /> {t("achats.ajouterLigne")}
            </button>
          )}
        </div>

        {lignes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("achats.aucuneLigne")}</p>
        ) : (
          <div className="sb-table-scroll">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>{t("achats.colArticleLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colQuantiteCommandee")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colQuantiteRecue")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colCoutUnitaire")}</th>
                  {modifiable && <th></th>}
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    <td className="sb-nom-tronque" title={nomLigne(l)}>
                      {tronquerMilieuNom(nomLigne(l))}
                      {!l.article_id && <span className="sb-badge sb-badge-emerald" style={{ marginLeft: 6, fontSize: 10 }}>{t("achats.nouvelArticleBadge")}</span>}
                    </td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>{l.quantite_commandee} {uniteLabel(uniteLigne(l))}</td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>{l.quantite_recue}</td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(l.cout_unitaire_prevu)}</td>
                    {modifiable && (
                      <td>
                        <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => supprimerLigne(l)} disabled={l.quantite_recue > 0}>
                          <Trash2 size={12} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="sb-form-grid" style={{ marginTop: 14, maxWidth: 240 }}>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("commandesFournisseurs.fraisAnnexesPrevusLabel")}</label>
            {modifiable ? (
              <input
                className="sb-input"
                type="number"
                min={0}
                defaultValue={commande.frais_annexes_prevus}
                onBlur={(e) => majFraisPrevus(e.target.value)}
              />
            ) : (
              <div style={{ fontSize: 14, fontWeight: 600 }}>{fmt(commande.frais_annexes_prevus)}</div>
            )}
          </div>
        </div>
      </div>

      <div className="sb-card" style={{ marginBottom: 16, maxWidth: 360 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandesFournisseurs.recapTitle")}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("commandesFournisseurs.colTotal")}</span>
          <span className="sb-mono">{fmt(total)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("commandesFournisseurs.colPaye")}</span>
          <span className="sb-mono">{fmt(paye)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 700, padding: "8px 0 0", borderTop: "1px solid var(--line)", marginTop: 6 }}>
          <span>{t("commandesFournisseurs.colResteDu")}</span>
          <span className="sb-mono">{fmt(resteDu)}</span>
        </div>
      </div>

      {actionError && <p style={{ fontSize: 12.5, color: "var(--coral)", margin: "0 0 12px" }}>{actionError}</p>}

      <div className="sb-detail-actions">
        {commande.statut === "brouillon" && (
          <>
            <button className="sb-btn sb-btn-emerald" onClick={marquerCommandee} disabled={lignes.length === 0}>
              <CheckCircle2 size={15} /> {t("commandesFournisseurs.marquerCommandee")}
            </button>
            <button className="sb-btn sb-btn-ghost" style={{ color: "var(--coral)" }} onClick={supprimerBrouillon}>
              <Trash2 size={15} /> {t("commandesFournisseurs.supprimerBrouillon")}
            </button>
          </>
        )}
        {["commandee", "partiellement_recue"].includes(commande.statut) && (
          <>
            <button className="sb-btn sb-btn-emerald" onClick={() => router.push(`/achats/nouvelle?commande=${commande.id}`)}>
              <TruckIcon size={15} /> {t("commandesFournisseurs.receptionner")}
            </button>
            <button className="sb-btn sb-btn-ghost" style={{ color: "var(--coral)" }} onClick={annuler}>
              <XCircle size={15} /> {t("commandesFournisseurs.annuler")}
            </button>
          </>
        )}
        {commande.statut !== "brouillon" && (
          <button className="sb-btn sb-btn-ghost" onClick={() => setPreviewOpen(true)}>
            <Download size={15} /> {t("achats.telechargerPdf")}
          </button>
        )}
      </div>

      <div className="sb-card" style={{ marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("commandesFournisseurs.paiementsTitle")}</div>
          {!["brouillon", "annulee"].includes(commande.statut) && (
            <div style={{ display: "flex", gap: 8 }}>
              <button className="sb-btn sb-btn-ghost" onClick={ouvrirRemboursement}>
                <RotateCcw size={14} /> {t("commandesFournisseurs.enregistrerRemboursement")}
              </button>
              <button className="sb-btn sb-btn-primary" onClick={ouvrirPaiement} disabled={resteDu <= 0}>
                <Banknote size={14} /> {t("commandesFournisseurs.enregistrerPaiement")}
              </button>
            </div>
          )}
        </div>
        {paiements.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandesFournisseurs.aucunPaiement")}</p>
        ) : (
          <div className="sb-table-scroll">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>{t("dashboard.colDate")}</th>
                  <th>{t("commandesFournisseurs.colMode")}</th>
                  <th>{t("commandesFournisseurs.colType")}</th>
                  <th>{t("commandesFournisseurs.colNote")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colMontant")}</th>
                </tr>
              </thead>
              <tbody>
                {paiements.map((p) => (
                  <tr key={p.id}>
                    <td>{new Date(p.date_paiement).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td>{t(`commandesFournisseurs.mode.${p.mode_paiement}`)}</td>
                    <td>{t(`commandesFournisseurs.typePaiement.${p.type_paiement}`)}</td>
                    <td className="sb-nom-tronque" style={{ color: "var(--muted)" }}>{p.note || "—"}</td>
                    <td className="sb-mono" style={{ textAlign: "right", color: p.sens === "entree" ? "var(--emerald)" : undefined }}>
                      {p.sens === "entree" ? "+" : "-"}{fmt(p.montant)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {ajoutOuvert && (
        <div className="sb-modal-overlay" onClick={() => setAjoutOuvert(false)}>
          <div className="sb-card" style={{ width: 420, background: "var(--card)", maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div className="sb-section-title">{t("achats.ajoutLigneModalTitle")}</div>

            <div className="sb-toggle-group" style={{ margin: "10px 0" }}>
              <button className={`sb-toggle-item${ligneForm.mode === "existant" ? " active" : ""}`} onClick={() => setLigneForm({ ...LIGNE_VIDE, mode: "existant" })}>
                {t("achats.modeArticleExistant")}
              </button>
              <button className={`sb-toggle-item${ligneForm.mode === "nouveau" ? " active" : ""}`} onClick={() => setLigneForm({ ...LIGNE_VIDE, mode: "nouveau" })}>
                {t("achats.modeNouvelArticle")}
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {ligneForm.mode === "existant" ? (
                <div className="sb-field">
                  <label>{t("nouvelle.articleLabel")}</label>
                  <ArticleSelect
                    articles={articles}
                    value={ligneForm.articleId}
                    onChange={(id) => setLigneForm({ ...ligneForm, articleId: id })}
                    isDisabled={() => false}
                    placeholder={t("nouvelle.selectArticle")}
                    emptyLabel={t("common.aucunResultatArticle")}
                    getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)}`}
                  />
                </div>
              ) : (
                <>
                  <div className="sb-field">
                    <label>{t("articles.nomLabel")}</label>
                    <ClearableInput
                      placeholder={t("articles.nomPlaceholder")}
                      value={ligneForm.nom}
                      onChange={(e) => setLigneForm({ ...ligneForm, nom: e.target.value })}
                      clearLabel={t("common.clearField")}
                    />
                    <ArticleDuplicateSuggestions
                      query={ligneForm.nom}
                      articles={tousLesArticles}
                      autresNoms={lignes.filter((l) => !l.article_id).map((l) => l.nom_nouvel_article)}
                      onSelect={(a) => setLigneForm({ ...LIGNE_VIDE, mode: "existant", articleId: a.id, quantite: ligneForm.quantite, coutUnitaire: ligneForm.coutUnitaire })}
                      t={t}
                    />
                  </div>
                  <div className="sb-form-grid">
                    <div className="sb-field">
                      <label>{t("articles.categorieLabel")}</label>
                      <select className="sb-input" value={ligneForm.categorieId} onChange={(e) => setLigneForm({ ...ligneForm, categorieId: e.target.value })}>
                        <option value="">{t("common.sansCategorie")}</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.nom}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sb-field">
                      <label>{t("articles.uniteLabel")}</label>
                      <select className="sb-input" value={ligneForm.unite} onChange={(e) => setLigneForm({ ...ligneForm, unite: e.target.value })}>
                        {UNITES.map((u) => (
                          <option key={u} value={u}>{uniteLabel(u)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <ImageUploadField
                    label={t("articles.photoLabel")}
                    businessId={business.id}
                    value={ligneForm.imageUrl}
                    onChange={(url) => setLigneForm((f) => ({ ...f, imageUrl: url }))}
                  />
                </>
              )}

              <div className="sb-form-grid">
                <div className="sb-field">
                  <label>{t("achats.quantiteLabel")}</label>
                  <input className="sb-input" type="number" min={1} value={ligneForm.quantite} onChange={(e) => setLigneForm({ ...ligneForm, quantite: e.target.value })} />
                </div>
                <PrixAchatConvertible
                  t={t}
                  label={t("commandesFournisseurs.coutUnitairePrevuLabel")}
                  placeholder={t("articles.prixAchatPlaceholder")}
                  value={ligneForm.coutUnitaire}
                  onValueChange={(v) => setLigneForm({ ...ligneForm, coutUnitaire: v })}
                  tauxDefaut={commande.taux_change_valeur}
                  deviseDefaut={commande.taux_change_devise}
                />
              </div>

              {ligneError && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0 }}>{ligneError}</p>}
              <button className="sb-btn sb-btn-emerald" style={{ justifyContent: "center" }} onClick={ajouterLigne}>
                <CheckCircle2 size={14} /> {t("achats.confirmerAjoutLigne")}
              </button>
            </div>
          </div>
        </div>
      )}

      {paiementOuvert && (
        <div className="sb-modal-overlay" onClick={() => setPaiementOuvert(false)}>
          <div className="sb-card" style={{ width: 400, maxWidth: "95vw" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div className="sb-section-title" style={{ margin: 0 }}>{t("commandesFournisseurs.enregistrerPaiement")}</div>
              <button onClick={() => setPaiementOuvert(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={16} />
              </button>
            </div>

            <div className="sb-field" style={{ marginBottom: 10 }}>
              <label>{t("commandesFournisseurs.montantLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={1}
                max={resteDu}
                value={paiementForm.montant}
                onChange={(e) => {
                  setPaiementForm({ ...paiementForm, montant: e.target.value });
                  setPrelevementPropose(null);
                }}
              />
              <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("commandesFournisseurs.resteDuHint", { montant: fmt(resteDu) })}</p>
            </div>
            <div className="sb-form-grid" style={{ marginBottom: 10 }}>
              <div className="sb-field" style={{ margin: 0 }}>
                <label>{t("commandesFournisseurs.modeLabel")}</label>
                <select className="sb-input" value={paiementForm.mode} onChange={(e) => setPaiementForm({ ...paiementForm, mode: e.target.value })}>
                  <option value="especes">{t("commandesFournisseurs.mode.especes")}</option>
                  <option value="mobile_money">{t("commandesFournisseurs.mode.mobile_money")}</option>
                  <option value="virement">{t("commandesFournisseurs.mode.virement")}</option>
                </select>
              </div>
              <div className="sb-field" style={{ margin: 0 }}>
                <label>{t("commandesFournisseurs.typeLabel")}</label>
                <select className="sb-input" value={paiementForm.type} onChange={(e) => setPaiementForm({ ...paiementForm, type: e.target.value })}>
                  <option value="marchandise">{t("commandesFournisseurs.typePaiement.marchandise")}</option>
                  <option value="frais_annexes">{t("commandesFournisseurs.typePaiement.frais_annexes")}</option>
                </select>
              </div>
            </div>
            <div className="sb-field" style={{ marginBottom: 14 }}>
              <label>{t("commandesFournisseurs.noteLabel")}</label>
              <input className="sb-input" value={paiementForm.note} onChange={(e) => setPaiementForm({ ...paiementForm, note: e.target.value })} />
            </div>

            {prelevementPropose && (
              <div className="sb-card" style={{ background: "var(--amber-bg)", marginBottom: 14, padding: 10 }}>
                <p style={{ fontSize: 12.5, margin: "0 0 8px" }}>
                  {t("commandesFournisseurs.fondsInsuffisantMessage", { manque: fmt(prelevementPropose.manque), disponible: fmt(caisseSoldes?.marge_disponible || 0) })}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="sb-btn sb-btn-emerald"
                    disabled={prelevementPropose.manque > (caisseSoldes?.marge_disponible || 0)}
                    onClick={() => validerPaiement(prelevementPropose.manque)}
                  >
                    {t("commandesFournisseurs.prelever")}
                  </button>
                  <button className="sb-btn sb-btn-ghost" onClick={() => setPrelevementPropose(null)}>
                    {t("commandesFournisseurs.ignorer")}
                  </button>
                </div>
              </div>
            )}

            {paiementError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{paiementError}</p>}

            {!prelevementPropose && (
              <button
                className="sb-btn sb-btn-primary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => validerPaiement(undefined)}
                disabled={paiementSaving || !paiementForm.montant || Number(paiementForm.montant) <= 0 || Number(paiementForm.montant) > resteDu}
              >
                <Banknote size={14} /> {paiementSaving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmer")}
              </button>
            )}
          </div>
        </div>
      )}

      {remboursementOuvert && (
        <div className="sb-modal-overlay" onClick={() => setRemboursementOuvert(false)}>
          <div className="sb-card" style={{ width: 380, maxWidth: "95vw" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div className="sb-section-title" style={{ margin: 0 }}>{t("commandesFournisseurs.enregistrerRemboursement")}</div>
              <button onClick={() => setRemboursementOuvert(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={16} />
              </button>
            </div>
            <div className="sb-field" style={{ marginBottom: 10 }}>
              <label>{t("commandesFournisseurs.montantLabel")}</label>
              <input className="sb-input" type="number" min={1} value={remboursementMontant} onChange={(e) => setRemboursementMontant(e.target.value)} />
            </div>
            <div className="sb-field" style={{ marginBottom: 14 }}>
              <label>{t("commandesFournisseurs.noteLabel")}</label>
              <input className="sb-input" value={remboursementNote} onChange={(e) => setRemboursementNote(e.target.value)} />
            </div>
            {remboursementError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{remboursementError}</p>}
            <button
              className="sb-btn sb-btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={validerRemboursement}
              disabled={!remboursementMontant || Number(remboursementMontant) <= 0}
            >
              {t("commandesFournisseurs.confirmer")}
            </button>
          </div>
        </div>
      )}

      <PrintPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t("commandesFournisseurs.bonDeCommandeTitle")}
        nomFichier={`${commande.numero}.pdf`}
        getElement={getElementImpression}
        onCaptured={() => printRef.current?.classList.remove("sb-pdf-export-capture")}
        labelFermer={t("common.apercuFermer")}
        labelTelecharger={t("achats.telechargerPdf")}
        labelTelechargement={t("common.apercuTelechargement")}
        labelGeneration={t("achats.generationPdf")}
        labelErreur={(err) => t("achats.impressionError", { message: err.message })}
        labelPage={(p, total2) => t("common.pageSur", { page: p, total: total2 })}
      />

      {typeof document !== "undefined" &&
        createPortal(
          <div className="sb-reception-print" ref={printRef}>
            <div className="sb-reception-print-header">
              <div className="sb-reception-print-brand">
                {business?.logo_url ? (
                  <img src={business.logo_url} alt={business?.name || "Logo"} />
                ) : (
                  <div className="sb-reception-print-logo-fallback">{(business?.name || "Doka").slice(0, 2).toUpperCase()}</div>
                )}
                <span className="sb-reception-print-brand-name">{business?.name || t("common.defaultBusinessName")}</span>
              </div>
              <div className="sb-reception-print-title">
                <h1>{t("commandesFournisseurs.bonDeCommandeTitle")}</h1>
                <p className="sb-mono">{commande.numero}</p>
                <p>{new Date(commande.date_commande).toLocaleDateString(dateLocale(business?.langue))}</p>
              </div>
            </div>

            <div className="sb-reception-print-info sb-pdf-no-split">
              <div className="sb-reception-print-info-block">
                <h3>{t("achats.colFournisseur")}</h3>
                <div>{commande.fournisseurs?.nom}</div>
                <div>{commande.fournisseurs?.telephone || ""}</div>
              </div>
              <div className="sb-reception-print-info-block">
                <h3>{t("commandesFournisseurs.colStatut")}</h3>
                <div>{t(`commandesFournisseurs.statut.${commande.statut}`)}</div>
              </div>
            </div>

            <table className="sb-reception-print-table">
              <thead>
                <tr>
                  <th>{t("achats.colArticleLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colQuantiteCommandee")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colCoutUnitaire")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.recapTotal")}</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id} className="sb-pdf-no-split">
                    <td style={{ maxWidth: 260 }}>{tronquerMilieuNom(nomLigne(l), LONGUEUR_NOM_IMPRESSION)}</td>
                    <td style={{ textAlign: "right" }}>{l.quantite_commandee} {uniteLabel(uniteLigne(l))}</td>
                    <td style={{ textAlign: "right" }}>{fmt(l.cout_unitaire_prevu)}</td>
                    <td style={{ textAlign: "right" }}>{fmt(l.quantite_commandee * l.cout_unitaire_prevu)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="sb-reception-print-totals sb-pdf-no-split">
              <div className="sb-reception-print-totals-block">
                <div><span>{t("achats.recapFraisAnnexes")}</span><strong>{fmt(commande.frais_annexes_prevus)}</strong></div>
                <div className="total"><span>{t("achats.recapTotal")}</span><strong>{fmt(total)}</strong></div>
              </div>
            </div>

            <div className="sb-reception-print-footer">
              {platformLogo && <img src={platformLogo} alt="" />}
              {t("common.poweredBy")}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
