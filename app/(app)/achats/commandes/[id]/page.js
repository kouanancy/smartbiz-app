"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { ArrowLeft, Banknote, CheckCircle2, Download, Lock, Plus, RotateCcw, Trash2, TruckIcon, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import PrintPreviewModal from "@/components/PrintPreviewModal";

const STATUT_BADGE_CLASS = {
  brouillon: "sb-badge-amber",
  commandee: "sb-badge-amber",
  partiellement_recue: "sb-badge-amber",
  recue: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};
const MODIFIABLE = ["brouillon", "commandee", "partiellement_recue"];
const LONGUEUR_NOM_IMPRESSION = 40;

function totalFrais(frais) {
  return frais.reduce((s, f) => s + f.montant, 0);
}

function fraisVerrouille(f) {
  return f.montant_reparti > 0 || f.paye_immediatement;
}

function totalCommande(lignes, frais) {
  return lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + totalFrais(frais);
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
  const [frais, setFrais] = useState([]);
  const [paiements, setPaiements] = useState([]);
  const [platformLogo, setPlatformLogo] = useState("");

  const [actionError, setActionError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const printRef = useRef(null);

  async function charger() {
    const { data: cmd } = await supabase
      .from("commandes_fournisseurs")
      .select("*, fournisseurs(nom, telephone, pays)")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle();
    setCommande(cmd || null);
    if (!cmd) return;
    const [lignesRes, fraisRes, paiementsRes] = await Promise.all([
      supabase.from("commande_fournisseur_lignes").select("*, articles(nom, code, unite, image_url)").eq("commande_fournisseur_id", cmd.id).order("created_at", { ascending: true }),
      supabase.from("commande_fournisseur_frais").select("*").eq("commande_fournisseur_id", cmd.id).order("date_frais", { ascending: true }).order("created_at", { ascending: true }),
      supabase.from("commande_fournisseur_paiements").select("*").eq("commande_fournisseur_id", cmd.id).order("created_at", { ascending: false }),
    ]);
    setLignes(lignesRes.data || []);
    setFrais(fraisRes.data || []);
    setPaiements(paiementsRes.data || []);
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

  const modifiable = commande && MODIFIABLE.includes(commande.statut);
  const nomLigne = (l) => l.articles?.nom || l.nom_nouvel_article || "—";
  const uniteLigne = (l) => l.articles?.unite || l.unite;
  const totalMarchandise = lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0);
  const totalFraisValue = totalFrais(frais);
  const total = totalMarchandise + totalFraisValue;
  const paye = payeNet(paiements);
  const resteDu = Math.max(0, total - paye);

  async function supprimerLigne(ligne) {
    const { error } = await supabase.from("commande_fournisseur_lignes").delete().eq("id", ligne.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    charger();
  }

  async function majFrais(f, champs) {
    const { error } = await supabase.from("commande_fournisseur_frais").update(champs).eq("id", f.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    charger();
  }

  async function supprimerFrais(f) {
    const { error } = await supabase.from("commande_fournisseur_frais").delete().eq("id", f.id);
    if (error) {
      setActionError(error.message);
      return;
    }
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
    <div className="sb-page-wide">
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

      <div className="sb-split">
      <div className="sb-card sb-split-col-1" style={{ marginTop: 14, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("achats.colLignes")}</div>
          {modifiable && (
            <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/achats/commandes/${commande.id}/ligne/nouvelle`)}>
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

      </div>

      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("commandesFournisseurs.fraisAnnexesTitle")}</div>
          {modifiable && (
            <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/achats/commandes/${commande.id}/frais/nouveau`)}>
              <Plus size={14} /> {t("commandesFournisseurs.ajouterFrais")}
            </button>
          )}
        </div>

        {frais.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandesFournisseurs.aucunFrais")}</p>
        ) : (
          <div className="sb-table-scroll">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>{t("commandesFournisseurs.colFrais")}</th>
                  <th>{t("commandesFournisseurs.colLibelle")}</th>
                  <th>{t("commandesFournisseurs.colDate")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colMontant")}</th>
                  {modifiable && <th></th>}
                </tr>
              </thead>
              <tbody>
                {frais.map((f, i) => {
                  const verrouille = fraisVerrouille(f);
                  return (
                    <tr key={f.id}>
                      <td className="sb-mono">{t("commandesFournisseurs.fraisNumero", { n: i + 1 })}</td>
                      <td>
                        {modifiable && !verrouille ? (
                          <input
                            className="sb-input"
                            defaultValue={f.libelle}
                            onBlur={(e) => e.target.value.trim() && e.target.value !== f.libelle && majFrais(f, { libelle: e.target.value.trim() })}
                          />
                        ) : (
                          <span className="sb-nom-tronque" title={f.libelle}>
                            {f.libelle}
                            {verrouille && <Lock size={11} style={{ marginLeft: 6, verticalAlign: "middle", color: "var(--muted)" }} />}
                          </span>
                        )}
                      </td>
                      <td className="sb-mono">
                        {modifiable && !verrouille ? (
                          <input className="sb-input" type="date" defaultValue={f.date_frais} onBlur={(e) => e.target.value !== f.date_frais && majFrais(f, { date_frais: e.target.value })} />
                        ) : (
                          new Date(f.date_frais).toLocaleDateString(dateLocale(business?.langue))
                        )}
                      </td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>
                        {modifiable && !verrouille ? (
                          <input
                            className="sb-input"
                            type="number"
                            min={1}
                            defaultValue={f.montant}
                            style={{ textAlign: "right" }}
                            onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== f.montant && majFrais(f, { montant: Number(e.target.value) })}
                          />
                        ) : (
                          fmt(f.montant)
                        )}
                      </td>
                      {modifiable && (
                        <td>
                          {!verrouille && (
                            <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => supprimerFrais(f)}>
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <aside className="sb-split-aside">
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandesFournisseurs.recapTitle")}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("commandesFournisseurs.colTotalMarchandise")}</span>
          <span className="sb-mono">{fmt(totalMarchandise)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("commandesFournisseurs.colTotalFrais")}</span>
          <span className="sb-mono">{fmt(totalFraisValue)}</span>
        </div>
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
      </aside>

      <div className="sb-card sb-split-col-1" style={{ marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>{t("commandesFournisseurs.paiementsTitle")}</div>
          {!["brouillon", "annulee"].includes(commande.statut) && (
            <div style={{ display: "flex", gap: 8 }}>
              <button className="sb-btn sb-btn-ghost" onClick={() => router.push(`/achats/commandes/${commande.id}/remboursement`)}>
                <RotateCcw size={14} /> {t("commandesFournisseurs.enregistrerRemboursement")}
              </button>
              <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/achats/commandes/${commande.id}/paiement`)} disabled={resteDu <= 0}>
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
      </div>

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
                <div><span>{t("achats.recapFraisAnnexes")}</span><strong>{fmt(totalFrais(frais))}</strong></div>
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
