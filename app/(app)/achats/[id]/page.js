"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import { ArrowLeft, CheckCircle2, Download, Plus, Trash2, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import PrintPreviewModal from "@/components/PrintPreviewModal";
import ClearableInput from "@/components/ClearableInput";

const STATUT_BADGE_CLASS = { brouillon: "sb-badge-amber", validee: "sb-badge-emerald", annulee: "sb-badge-coral" };
const LONGUEUR_NOM_IMPRESSION = 40;

export default function ReceptionDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);

  const [reception, setReception] = useState(undefined);
  const [lignes, setLignes] = useState([]);
  const [platformLogo, setPlatformLogo] = useState("");

  const [validating, setValidating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [articlesCreesSansPrix, setArticlesCreesSansPrix] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const printRef = useRef(null);

  async function charger() {
    const { data: rec } = await supabase
      .from("receptions")
      .select("*, commandes_fournisseurs(numero)")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle();
    setReception(rec || null);
    if (!rec) return;
    const { data: lig } = await supabase
      .from("reception_lignes")
      .select("*, articles(nom, code, unite, image_url)")
      .eq("reception_id", rec.id)
      .order("created_at", { ascending: true });
    setLignes(lig || []);
    return lig || [];
  }

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      await charger();
      const { data } = await supabase.from("parametres_globaux").select("logo_url").limit(1).maybeSingle();
      if (!active) return;
      setPlatformLogo(data?.logo_url || "");
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- charger() ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente
  }, [business?.id, params.id]);

  const estBrouillon = reception?.statut === "brouillon";

  // Après l'ajout/la suppression d'une ligne : si une seule ligne reste et
  // que les frais étaient groupés, ils sont automatiquement reportés sur
  // cet article restant (la case se grise de nouveau) — voir point 4 de la
  // demande. Le prorata exact lui-même n'est de toute façon recalculé
  // qu'à la validation (valider_reception(), côté base) ; ceci n'ajuste
  // que ce qui est affiché/saisi tant que la réception est un brouillon.
  async function ajusterFraisGroupesSiUnSeul(nouvellesLignes) {
    if (nouvellesLignes.length !== 1 || !reception.frais_groupes) return;
    const seule = nouvellesLignes[0];
    await supabase.from("reception_lignes").update({ frais_annexes: reception.frais_total }).eq("id", seule.id);
    await supabase.from("receptions").update({ frais_groupes: false, frais_total: 0 }).eq("id", reception.id);
  }

  async function supprimerLigne(ligne) {
    const { error } = await supabase.from("reception_lignes").delete().eq("id", ligne.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    const { data: lig } = await supabase
      .from("reception_lignes")
      .select("*, articles(nom, code, unite, image_url)")
      .eq("reception_id", reception.id)
      .order("created_at", { ascending: true });
    const nouvelles = lig || [];
    setLignes(nouvelles);
    await ajusterFraisGroupesSiUnSeul(nouvelles);
    await charger();
  }

  async function toggleFraisGroupes() {
    if (lignes.length < 2) return;
    if (reception.frais_groupes) {
      await supabase.from("receptions").update({ frais_groupes: false, frais_total: 0 }).eq("id", reception.id);
    } else {
      const somme = lignes.reduce((s, l) => s + (l.frais_annexes || 0), 0);
      await supabase.from("receptions").update({ frais_groupes: true, frais_total: somme }).eq("id", reception.id);
    }
    await charger();
  }

  async function majReception(champs) {
    await supabase.from("receptions").update(champs).eq("id", reception.id);
    await charger();
  }

  async function valider() {
    setValidating(true);
    setActionError("");
    const { error } = await supabase.rpc("valider_reception", { p_reception_id: reception.id }).single();
    if (error) {
      setActionError(error.message);
      setValidating(false);
      return;
    }
    const lig = await charger();
    // Les lignes "nouvel article" (nom_nouvel_article non vide) viennent
    // de créer un article sans prix de vente (voir supabase-articles-
    // prix-vente-migration.sql) -- à définir dans sa fiche avant qu'il ne
    // devienne vendable n'importe où dans l'app.
    setArticlesCreesSansPrix(
      lig.filter((l) => l.nom_nouvel_article).map((l) => ({ id: l.article_id, nom: l.articles?.nom || l.nom_nouvel_article }))
    );
  }

  async function annuler() {
    if (!window.confirm(t("achats.confirmAnnuler"))) return;
    const { error } = await supabase.rpc("annuler_reception", { p_reception_id: reception.id }).single();
    if (error) {
      window.alert(error.message);
      return;
    }
    await charger();
  }

  async function supprimerBrouillon() {
    if (!window.confirm(t("achats.confirmSupprimerBrouillon"))) return;
    const { error } = await supabase.from("receptions").delete().eq("id", reception.id);
    if (error) {
      window.alert(error.message);
      return;
    }
    router.push("/achats/receptions");
  }

  function getElementImpression() {
    const el = printRef.current;
    el?.classList.add("sb-pdf-export-capture");
    return el;
  }

  if (reception === undefined) return <p className="sb-sub">{t("common.loading")}</p>;

  if (reception === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/achats/receptions")}>
          <ArrowLeft size={15} /> {t("achats.detailBackToList")}
        </button>
        <p className="sb-sub">{t("achats.detailNotFound")}</p>
      </div>
    );
  }

  const totalAchat = lignes.reduce((s, l) => s + l.quantite * l.cout_unitaire, 0);
  const totalFrais = estBrouillon
    ? reception.frais_groupes
      ? Number(reception.frais_total) || 0
      : lignes.reduce((s, l) => s + (l.frais_annexes || 0), 0)
    : lignes.reduce((s, l) => s + (l.frais_repartis || 0), 0);
  const totalGeneral = totalAchat + totalFrais;
  const fraisGroupesDisponible = lignes.length >= 2;

  const nomLigne = (l) => l.articles?.nom || l.nom_nouvel_article || "—";
  const uniteLigne = (l) => l.articles?.unite || l.unite;

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/achats/receptions")}>
        <ArrowLeft size={15} /> {t("achats.detailBackToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1 sb-mono">{reception.numero}</h1>
          <p className="sb-sub">{new Date(reception.date_reception).toLocaleDateString(dateLocale(business?.langue))}</p>
          {reception.commandes_fournisseurs && (
            <p className="sb-sub" style={{ margin: "2px 0 0" }}>
              {t("achats.depuisCommandeFournisseur")}{" "}
              <Link href={`/achats/commandes/${reception.commande_fournisseur_id}`} style={{ textDecoration: "underline" }}>
                {reception.commandes_fournisseurs.numero}
              </Link>
            </p>
          )}
        </div>
        <span className={`sb-badge ${STATUT_BADGE_CLASS[reception.statut]}`} style={{ fontSize: 13, padding: "6px 12px" }}>
          {t(`achats.statut.${reception.statut}`)}
        </span>
      </div>

      <div className="sb-split">
      <div className="sb-card sb-split-col-1" style={{ marginTop: 14, marginBottom: 16 }}>
        <div className="sb-form-grid">
          <div className="sb-field">
            <label>{t("achats.fournisseurLabel")}</label>
            {estBrouillon ? (
              <ClearableInput
                placeholder={t("achats.fournisseurPlaceholder")}
                value={reception.fournisseur || ""}
                onChange={(e) => setReception({ ...reception, fournisseur: e.target.value })}
                onBlur={() => majReception({ fournisseur: reception.fournisseur?.trim() || null })}
                clearLabel={t("common.clearField")}
              />
            ) : (
              <div style={{ fontSize: 14, fontWeight: 600 }}>{reception.fournisseur || "—"}</div>
            )}
          </div>
          <div className="sb-field">
            <label>{t("achats.dateLabel")}</label>
            {estBrouillon ? (
              <input
                className="sb-input"
                type="date"
                value={reception.date_reception}
                onChange={(e) => setReception({ ...reception, date_reception: e.target.value })}
                onBlur={(e) => majReception({ date_reception: e.target.value })}
              />
            ) : (
              <div style={{ fontSize: 14, fontWeight: 600 }}>{new Date(reception.date_reception).toLocaleDateString(dateLocale(business?.langue))}</div>
            )}
          </div>
        </div>
      </div>

      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("achats.colLignes")}</div>
          {estBrouillon && (
            <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/achats/${reception.id}/ligne/nouvelle`)}>
              <Plus size={14} /> {t("achats.ajouterLigne")}
            </button>
          )}
        </div>

        {lignes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("achats.aucuneLigne")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th style={{ width: "28%" }}>{t("achats.colArticleLigne")}</th>
                <th style={{ textAlign: "right" }}>{t("achats.colQuantite")}</th>
                <th style={{ textAlign: "right" }}>{t("achats.colCoutUnitaire")}</th>
                <th style={{ textAlign: "right" }}>{t("achats.colFraisLigne")}</th>
                {!estBrouillon && <th style={{ textAlign: "right" }}>{t("achats.colCoutRevient")}</th>}
                {!estBrouillon && <th style={{ textAlign: "right" }}>{t("achats.colStock")}</th>}
                {estBrouillon && <th style={{ width: 36 }}></th>}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.id}>
                  <td className="sb-nom-tronque" title={nomLigne(l)} data-label={t("achats.colArticleLigne")}>
                    {tronquerMilieuNom(nomLigne(l))}
                    {!l.article_id && <span className="sb-badge sb-badge-emerald" style={{ marginLeft: 6, fontSize: 10 }}>{t("achats.nouvelArticleBadge")}</span>}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("achats.colQuantite")}>{l.quantite} {uniteLabel(uniteLigne(l))}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("achats.colCoutUnitaire")}>{fmt(l.cout_unitaire)}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("achats.colFraisLigne")}>{fmt(reception.frais_groupes && estBrouillon ? 0 : estBrouillon ? l.frais_annexes || 0 : l.frais_repartis || 0)}</td>
                  {!estBrouillon && <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("achats.colCoutRevient")}>{fmt(l.cout_revient_unitaire)}</td>}
                  {!estBrouillon && <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("achats.colStock")}>{l.stock_avant} → {l.stock_apres}</td>}
                  {estBrouillon && (
                    <td data-label="">
                      <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => supprimerLigne(l)}>
                        <Trash2 size={12} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {estBrouillon && (
          <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, opacity: fraisGroupesDisponible ? 1 : 0.5 }}>
              <input type="checkbox" checked={reception.frais_groupes} disabled={!fraisGroupesDisponible} onChange={toggleFraisGroupes} />
              {t("achats.fraisGroupesLabel")}
            </label>
            {!fraisGroupesDisponible && <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{t("achats.fraisGroupesHint")}</span>}
            {reception.frais_groupes && (
              <div className="sb-field" style={{ maxWidth: 180, margin: 0 }}>
                <input
                  className="sb-input"
                  type="number"
                  min={0}
                  value={reception.frais_total}
                  onChange={(e) => setReception({ ...reception, frais_total: e.target.value })}
                  onBlur={(e) => majReception({ frais_total: Number(e.target.value) || 0 })}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <aside className="sb-split-aside">
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("achats.recapTitle")}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("achats.recapTotalAchat")}</span>
          <span className="sb-mono">{fmt(totalAchat)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("achats.recapFraisAnnexes")}</span>
          <span className="sb-mono">{fmt(totalFrais)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 700, padding: "8px 0 0", borderTop: "1px solid var(--line)", marginTop: 6 }}>
          <span>{t("achats.recapTotal")}</span>
          <span className="sb-mono">{fmt(totalGeneral)}</span>
        </div>
      </div>

      {actionError && <p style={{ fontSize: 12.5, color: "var(--coral)", margin: "0 0 12px" }}>{actionError}</p>}

      <div className="sb-detail-actions">
        {estBrouillon && (
          <button className="sb-btn sb-btn-primary" onClick={valider} disabled={validating || lignes.length === 0}>
            <CheckCircle2 size={15} /> {validating ? t("achats.validationEnCours") : t("achats.validerReception")}
          </button>
        )}
        {reception.statut !== "brouillon" && (
          <button className="sb-btn sb-btn-ghost" onClick={() => setPreviewOpen(true)}>
            <Download size={15} /> {t("achats.telechargerPdf")}
          </button>
        )}
        {estBrouillon && (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={supprimerBrouillon}>
            <Trash2 size={15} /> {t("achats.supprimerBrouillon")}
          </button>
        )}
        {reception.statut === "validee" && (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={annuler}>
            <XCircle size={15} /> {t("achats.annulerReception")}
          </button>
        )}
      </div>

      {articlesCreesSansPrix.length > 0 && (
        <div className="sb-badge sb-badge-amber" style={{ marginTop: 12, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "8px 12px", fontSize: 12.5 }}>
          <span>{t("achats.prixVenteADefinirMessage")}</span>
          {articlesCreesSansPrix.map((a, i) => (
            <span key={a.id}>
              <Link href={`/articles/${a.id}`} style={{ textDecoration: "underline" }}>
                {a.nom}
              </Link>
              {i < articlesCreesSansPrix.length - 1 ? "," : ""}
            </span>
          ))}
        </div>
      )}
      </aside>
      </div>

      <PrintPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t("achats.rapportTitle")}
        nomFichier={`${reception.numero}.pdf`}
        getElement={getElementImpression}
        onCaptured={() => printRef.current?.classList.remove("sb-pdf-export-capture")}
        labelFermer={t("common.apercuFermer")}
        labelTelecharger={t("achats.telechargerPdf")}
        labelTelechargement={t("common.apercuTelechargement")}
        labelGeneration={t("achats.generationPdf")}
        labelErreur={(err) => t("achats.impressionError", { message: err.message })}
        labelPage={(p, total) => t("common.pageSur", { page: p, total })}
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
                <h1>{t("achats.rapportTitle")}</h1>
                <p className="sb-mono">{reception.numero}</p>
                <p>{new Date(reception.date_reception).toLocaleDateString(dateLocale(business?.langue))}</p>
              </div>
            </div>

            <div className="sb-reception-print-info sb-pdf-no-split">
              <div className="sb-reception-print-info-block">
                <h3>{t("achats.colFournisseur")}</h3>
                <div>{reception.fournisseur || "—"}</div>
              </div>
              <div className="sb-reception-print-info-block">
                <h3>{t("commandes.colStatut")}</h3>
                <div>{t(`achats.statut.${reception.statut}`)}</div>
              </div>
            </div>

            <table className="sb-reception-print-table">
              <thead>
                <tr>
                  <th>{t("achats.colArticleLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colQuantite")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colCoutUnitaire")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colFraisLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("achats.colCoutRevient")}</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id} className="sb-pdf-no-split">
                    <td style={{ maxWidth: 260 }}>{tronquerMilieuNom(nomLigne(l), LONGUEUR_NOM_IMPRESSION)}</td>
                    <td style={{ textAlign: "right" }}>{l.quantite} {uniteLabel(uniteLigne(l))}</td>
                    <td style={{ textAlign: "right" }}>{fmt(l.cout_unitaire)}</td>
                    <td style={{ textAlign: "right" }}>{fmt(estBrouillon ? l.frais_annexes || 0 : l.frais_repartis || 0)}</td>
                    <td style={{ textAlign: "right" }}>{fmt(l.cout_revient_unitaire || l.cout_unitaire)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="sb-reception-print-totals sb-pdf-no-split">
              <div className="sb-reception-print-totals-block">
                <div><span>{t("achats.recapTotalAchat")}</span><strong>{fmt(totalAchat)}</strong></div>
                <div><span>{t("achats.recapFraisAnnexes")}</span><strong>{fmt(totalFrais)}</strong></div>
                <div className="total"><span>{t("achats.recapTotal")}</span><strong>{fmt(totalGeneral)}</strong></div>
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
