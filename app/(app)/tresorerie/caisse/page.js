"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { ArrowLeft, Download, FileSpreadsheet } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import { exportToExcel, dateFichier } from "@/lib/exportExcel";
import Pagination from "@/components/Pagination";
import PrintPreviewModal from "@/components/PrintPreviewModal";

const PERIODE_JOURS = { semaine: 7, mois: 30, trimestre: 90, semestre: 180, annee: 365 };
const PERIODES = ["tous", "semaine", "mois", "trimestre", "semestre", "annee"];
const TYPES = ["tous", "livraison", "acompte", "retour", "dime", "apport", "prelevement", "sortie_achat", "depense", "ouverture"];

// Regroupement des valeurs brutes de caisse_mouvements.type (voir
// supabase-caisse-migration.sql) sous un filtre plus parlant pour une
// commerçante — "acompte" couvre aussi bien sa réception que son
// remboursement, un paiement anticipé Mobile Money ou son annulation ;
// "prelevement" couvre aussi le transfert interne vers une sortie
// d'achat (futur module Commandes fournisseurs).
const TYPES_SQL = {
  livraison: ["livraison", "livraison_solde_acompte"],
  acompte: ["acompte_recu", "acompte_rembourse", "paye_totalite_recu", "paye_totalite_rembourse"],
  retour: ["retour"],
  dime: ["dime_commande", "dime_ajustement_retour", "dime_verse"],
  apport: ["apport"],
  prelevement: ["prelevement", "transfert_marge_achats"],
  sortie_achat: ["sortie_achat"],
  depense: ["depense", "depense_annulee"],
  ouverture: ["ouverture"],
};

const LIGNE_CLASS = {
  fonds_roulement: "sb-badge-amber",
  marge_reelle: "sb-badge-emerald",
  acomptes_attente: "sb-badge",
  dime_a_verser: "sb-badge-coral",
};

export default function CaisseJournalPage() {
  const router = useRouter();
  const { business } = useAuth();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const ligneLabel = (l) => t(`caisse.ligne.${l}`);

  const [periode, setPeriode] = useState("tous");
  const [type, setType] = useState("tous");
  const [page, setPage] = useState(0);
  const [lignes, setLignes] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [lignesImpression, setLignesImpression] = useState([]);
  const [platformLogo, setPlatformLogo] = useState("");
  const printRef = useRef(null);

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/tresorerie");
  }, [business, router]);

  useEffect(() => {
    supabase.from("parametres_globaux").select("logo_url").limit(1).maybeSingle().then(({ data }) => setPlatformLogo(data?.logo_url || ""));
  }, []);

  function appliquerFiltres(requete) {
    let q = requete.eq("business_id", business.id);
    if (periode !== "tous") {
      const depuis = new Date(Date.now() - PERIODE_JOURS[periode] * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      q = q.gte("date_mouvement", depuis);
    }
    if (type !== "tous") {
      q = q.in("type", TYPES_SQL[type]);
    }
    return q.order("date_mouvement", { ascending: false }).order("created_at", { ascending: false });
  }

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function charger() {
      setLoading(true);
      const { data, count } = await appliquerFiltres(
        supabase.from("caisse_mouvements").select("*, commandes(numero), retours(numero)", { count: "exact" })
      ).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      setLignes(data || []);
      setTotalCount(count || 0);
      setLoading(false);
    }
    charger();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- appliquerFiltres ferme sur business/periode/type, redéfinie à chaque rendu mais toujours équivalente pour ces mêmes valeurs
  }, [business?.id, periode, type, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- un changement de filtre doit revenir à la première page, jamais pendant le rendu lui-même
    setPage(0);
  }, [periode, type]);

  async function chargerPourExport() {
    const { data } = await appliquerFiltres(supabase.from("caisse_mouvements").select("*, commandes(numero), retours(numero)"));
    return data || [];
  }

  function referenceLigne(l) {
    return l.commandes?.numero || l.retours?.numero || "—";
  }

  async function exporterExcel() {
    const toutes = await chargerPourExport();
    const rows = toutes.map((l) => ({
      [t("caisse.colDate")]: new Date(l.date_mouvement).toLocaleDateString(dateLocale(business?.langue)),
      [t("caisse.colLibelle")]: l.libelle || "—",
      [t("caisse.colLigne")]: ligneLabel(l.ligne),
      [t("caisse.colMontant")]: l.montant,
      [t("caisse.colReference")]: referenceLigne(l),
    }));
    exportToExcel(`journal-caisse-${dateFichier()}.xlsx`, "Journal de caisse", rows);
  }

  async function ouvrirApercu() {
    setLignesImpression(await chargerPourExport());
    setPreviewOpen(true);
  }

  function getElementImpression() {
    const el = printRef.current;
    el?.classList.add("sb-pdf-export-capture");
    return el;
  }

  return (
    <>
      <div className="sb-page-wide">
        <button className="sb-btn sb-btn-ghost" style={{ marginBottom: 14 }} onClick={() => router.push("/tresorerie")}>
          <ArrowLeft size={14} /> {t("common.retour")}
        </button>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h1 className="sb-h1">{t("caisse.journalTitle")}</h1>
            <p className="sb-sub">{t("caisse.journalSubtitle")}</p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="sb-btn sb-btn-ghost" onClick={exporterExcel}>
              <FileSpreadsheet size={13} /> {t("common.exporterExcel")}
            </button>
            <button className="sb-btn sb-btn-primary" onClick={ouvrirApercu}>
              <Download size={13} /> {t("caisse.telechargerPdf")}
            </button>
          </div>
        </div>

        <div className="sb-card" style={{ marginTop: 16, marginBottom: 16, display: "flex", gap: 14, flexWrap: "wrap" }}>
          <div className="sb-toggle-group">
            {PERIODES.map((key) => (
              <button key={key} className={`sb-toggle-item${periode === key ? " active" : ""}`} onClick={() => setPeriode(key)}>
                {t(`caisse.periode.${key}`)}
              </button>
            ))}
          </div>
          <select className="sb-input" style={{ width: "auto" }} value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((key) => (
              <option key={key} value={key}>
                {t(`caisse.type.${key}`)}
              </option>
            ))}
          </select>
        </div>

        <div className="sb-card">
          {loading ? (
            <p className="sb-sub">{t("tresorerie.loading")}</p>
          ) : lignes.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("caisse.aucunMouvement")}</p>
          ) : (
            <table className="sb-table sb-table-cards">
              <thead>
                <tr>
                  <th>{t("caisse.colDate")}</th>
                  <th>{t("caisse.colLibelle")}</th>
                  <th>{t("caisse.colLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("caisse.colMontant")}</th>
                  <th>{t("caisse.colReference")}</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    <td className="sb-mono" data-label={t("caisse.colDate")}>{new Date(l.date_mouvement).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td data-label={t("caisse.colLibelle")}>{l.libelle || "—"}</td>
                    <td data-label={t("caisse.colLigne")}>
                      <span className={`sb-badge ${LIGNE_CLASS[l.ligne]}`}>{ligneLabel(l.ligne)}</span>
                    </td>
                    <td className="sb-mono" style={{ textAlign: "right", color: l.montant >= 0 ? "var(--emerald)" : "var(--coral)" }} data-label={t("caisse.colMontant")}>
                      {l.montant >= 0 ? "+" : ""}{fmt(l.montant)}
                    </td>
                    <td data-label={t("caisse.colReference")}>
                      {l.commande_id ? (
                        <Link href={`/commandes/${l.commande_id}`} style={{ textDecoration: "underline" }}>
                          {referenceLigne(l)}
                        </Link>
                      ) : (
                        referenceLigne(l)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pagination page={page} totalPages={Math.ceil(totalCount / PAGE_SIZE)} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: Math.max(1, Math.ceil(totalCount / PAGE_SIZE)) })} />
        </div>
      </div>

      <PrintPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t("caisse.journalTitle")}
        nomFichier={`journal-caisse-${dateFichier()}.pdf`}
        getElement={getElementImpression}
        onCaptured={() => printRef.current?.classList.remove("sb-pdf-export-capture")}
        labelFermer={t("common.apercuFermer")}
        labelTelecharger={t("caisse.telechargerPdf")}
        labelTelechargement={t("common.apercuTelechargement")}
        labelGeneration={t("tresorerie.generationPdf")}
        labelErreur={t("tresorerie.pdfError")}
        labelPage={(p, total) => t("common.pageSur", { page: p, total })}
      />

      {typeof document !== "undefined" &&
        createPortal(
          <div className="sb-tresorerie-print" ref={printRef}>
            <div className="sb-tresorerie-print-header">
              <div className="sb-tresorerie-print-brand">
                {business?.logo_url ? (
                  <img src={business.logo_url} alt={business?.name || "Logo"} />
                ) : (
                  <div className="sb-tresorerie-print-logo-fallback">{(business?.name || "Doka").slice(0, 2).toUpperCase()}</div>
                )}
                <span className="sb-tresorerie-print-brand-name">{business?.name || t("common.defaultBusinessName")}</span>
              </div>
              <div className="sb-tresorerie-print-title">
                <h1>{t("caisse.journalTitle")}</h1>
                <p>{t(`caisse.periode.${periode}`)} — {t(`caisse.type.${type}`)}</p>
              </div>
            </div>

            <table className="sb-tresorerie-print-table">
              <thead>
                <tr>
                  <th>{t("caisse.colDate")}</th>
                  <th>{t("caisse.colLibelle")}</th>
                  <th>{t("caisse.colLigne")}</th>
                  <th style={{ textAlign: "right" }}>{t("caisse.colMontant")}</th>
                  <th>{t("caisse.colReference")}</th>
                </tr>
              </thead>
              <tbody>
                {lignesImpression.map((l) => (
                  <tr key={l.id} className="sb-pdf-no-split">
                    <td>{new Date(l.date_mouvement).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td>{l.libelle || "—"}</td>
                    <td>{ligneLabel(l.ligne)}</td>
                    <td style={{ textAlign: "right" }}>{l.montant >= 0 ? "+" : ""}{fmt(l.montant)}</td>
                    <td>{l.commandes?.numero || l.retours?.numero || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="sb-tresorerie-print-footer">
              {platformLogo && <img src={platformLogo} alt="" />}
              {t("common.poweredBy")}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
