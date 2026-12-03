"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, HandCoins, PiggyBank, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";

const SOLDES_VIDES = { fonds_roulement: 0, marge_reelle: 0, acomptes_attente: 0, dime_a_verser: 0, marge_disponible: 0 };

// Section "Caisse" de la Trésorerie — entièrement distincte du
// chiffre d'affaires/marge affichés plus haut sur la page (voir
// supabase-caisse-migration.sql) : visible uniquement si
// business.module_achats_actif est vrai, affichée par TresoreriePage
// elle-même (app/(app)/tresorerie/page.js), qui ne fait aucune autre
// vérification que ce rendu conditionnel — ce composant gère entièrement
// son propre chargement et ses propres actions.
export default function CaisseSection() {
  const { business } = useAuth();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [chargement, setChargement] = useState(true);
  const [reglages, setReglages] = useState(null);
  const [soldes, setSoldes] = useState(SOLDES_VIDES);

  const [initOuvert, setInitOuvert] = useState(false);
  const [initForm, setInitForm] = useState({ date: "", fonds: "", marge: "", dime: "", dimeActive: true, tauxDime: "10" });
  const [initSaving, setInitSaving] = useState(false);
  const [initError, setInitError] = useState("");

  const [geste, setGeste] = useState(null); // 'apport' | 'prelevement' | 'dime' | null
  const [gesteMontant, setGesteMontant] = useState("");
  const [gesteNote, setGesteNote] = useState("");
  const [gesteCle, setGesteCle] = useState("");
  const [gesteSaving, setGesteSaving] = useState(false);
  const [gesteError, setGesteError] = useState("");

  async function charger() {
    if (!business?.id) return;
    const [{ data: r }, { data: s }] = await Promise.all([
      supabase.from("caisse_reglages").select("*").eq("business_id", business.id).maybeSingle(),
      supabase.from("caisse_soldes").select("*").eq("business_id", business.id).maybeSingle(),
    ]);
    setReglages(r || null);
    setSoldes(s || SOLDES_VIDES);
    setChargement(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial depuis Supabase (réglages + soldes), même principe que TresoreriePage.load() : aucune donnée synchrone à lire pendant le rendu
    charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- charger() ferme sur business.id, redéfinie à chaque rendu mais toujours équivalente
  }, [business?.id]);

  function ouvrirInit() {
    setInitForm({ date: new Date().toISOString().slice(0, 10), fonds: "", marge: "", dime: "", dimeActive: true, tauxDime: "10" });
    setInitError("");
    setInitOuvert(true);
  }

  async function validerInit() {
    setInitError("");
    setInitSaving(true);
    const { error } = await supabase.rpc("initialiser_caisse", {
      p_business_id: business.id,
      p_date_depart: initForm.date,
      p_solde_fonds: Number(initForm.fonds) || 0,
      p_solde_marge: Number(initForm.marge) || 0,
      p_solde_dime: Number(initForm.dime) || 0,
      p_dime_active: initForm.dimeActive,
      p_taux_dime: (Number(initForm.tauxDime) || 0) / 100,
    });
    setInitSaving(false);
    if (error) {
      setInitError(t("caisse.erreurGenerique", { message: error.message }));
      return;
    }
    setInitOuvert(false);
    charger();
  }

  function ouvrirGeste(type) {
    setGeste(type);
    setGesteMontant(type === "dime" ? String(Math.max(0, soldes.dime_a_verser)) : "");
    setGesteNote("");
    setGesteCle(crypto.randomUUID());
    setGesteError("");
  }

  async function validerGeste() {
    const montant = Number(gesteMontant);
    if (!montant || montant <= 0) return;
    setGesteError("");
    setGesteSaving(true);
    const fn = geste === "apport" ? "caisse_apport_fonds" : geste === "prelevement" ? "caisse_prelever_personnel" : "caisse_verser_dime";
    const { error } = await supabase.rpc(fn, {
      p_business_id: business.id,
      p_montant: montant,
      p_note: gesteNote || null,
      p_cle_idempotence: gesteCle,
    });
    setGesteSaving(false);
    if (error) {
      setGesteError(error.message);
      return;
    }
    setGeste(null);
    charger();
  }

  if (chargement) return null;

  if (!reglages) {
    return (
      <div className="sb-card" style={{ marginBottom: 20 }}>
        <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <PiggyBank size={15} /> {t("caisse.title")}
        </div>
        <p className="sb-sub" style={{ margin: "4px 0 14px" }}>{t("caisse.nonInitialiseeTexte")}</p>
        <button className="sb-btn sb-btn-primary" onClick={ouvrirInit}>
          {t("caisse.initialiser")}
        </button>

        {initOuvert && (
          <div className="sb-modal-overlay" onClick={() => setInitOuvert(false)}>
            <div className="sb-card" style={{ width: 440, maxWidth: "95vw" }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div className="sb-section-title" style={{ margin: 0 }}>{t("caisse.initialiser")}</div>
                <button onClick={() => setInitOuvert(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                  <X size={16} />
                </button>
              </div>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 14px" }}>{t("caisse.initialiserSub")}</p>

              <div className="sb-field" style={{ marginBottom: 12 }}>
                <label>{t("caisse.dateDepartLabel")}</label>
                <input className="sb-input" type="date" max={new Date().toISOString().slice(0, 10)} value={initForm.date} onChange={(e) => setInitForm({ ...initForm, date: e.target.value })} />
              </div>
              <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                <div className="sb-field" style={{ flex: 1, minWidth: 120 }}>
                  <label>{t("caisse.soldeFondsLabel")}</label>
                  <input className="sb-input" type="number" value={initForm.fonds} onChange={(e) => setInitForm({ ...initForm, fonds: e.target.value })} />
                </div>
                <div className="sb-field" style={{ flex: 1, minWidth: 120 }}>
                  <label>{t("caisse.soldeMargeLabel")}</label>
                  <input className="sb-input" type="number" value={initForm.marge} onChange={(e) => setInitForm({ ...initForm, marge: e.target.value })} />
                </div>
              </div>
              <div className="sb-field" style={{ marginBottom: 12 }}>
                <label>{t("caisse.soldeDimeLabel")}</label>
                <input className="sb-input" type="number" value={initForm.dime} onChange={(e) => setInitForm({ ...initForm, dime: e.target.value })} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <input
                  id="caisse-dime-active"
                  type="checkbox"
                  checked={initForm.dimeActive}
                  onChange={(e) => setInitForm({ ...initForm, dimeActive: e.target.checked })}
                />
                <label htmlFor="caisse-dime-active" style={{ fontSize: 13 }}>{t("caisse.dimeActiveLabel")}</label>
              </div>
              {initForm.dimeActive && (
                <div className="sb-field" style={{ marginBottom: 14 }}>
                  <label>{t("caisse.tauxDimeLabel")}</label>
                  <input className="sb-input" type="number" min={0} max={100} value={initForm.tauxDime} onChange={(e) => setInitForm({ ...initForm, tauxDime: e.target.value })} />
                </div>
              )}

              {initError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{initError}</p>}

              <button className="sb-btn sb-btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={validerInit} disabled={initSaving || !initForm.date}>
                {initSaving ? t("caisse.enregistrement") : t("caisse.initialiser")}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const caisseAuReel = soldes.fonds_roulement + soldes.marge_reelle + soldes.acomptes_attente;

  return (
    <div className="sb-card" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
          <PiggyBank size={15} /> {t("caisse.title")}
        </div>
        <Link href="/tresorerie/caisse" className="sb-btn sb-btn-ghost">
          {t("caisse.voirJournal")} <ChevronRight size={14} />
        </Link>
      </div>

      <div className="sb-grid-stats" style={{ marginBottom: 14 }}>
        <div className="sb-card">
          <div className="sb-stat-label">{t("caisse.fondsRoulement")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20 }}>{fmt(soldes.fonds_roulement)}</div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("caisse.margeReelle")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20, color: "var(--emerald)" }}>{fmt(soldes.marge_reelle)}</div>
          <p style={{ fontSize: 11, color: "var(--muted)", margin: "4px 0 0" }}>{t("caisse.margeDisponible", { montant: fmt(soldes.marge_disponible) })}</p>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("caisse.acomptesAttente")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20, color: "var(--muted)" }}>{fmt(soldes.acomptes_attente)}</div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("caisse.caisseAuReel")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20, color: "var(--accent)" }}>{fmt(caisseAuReel)}</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "stretch" }}>
        <div className="sb-card" style={{ flex: "1 1 220px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div>
            <div className="sb-stat-label">{t("caisse.dimeAVerser")}</div>
            <div className="sb-stat-value" style={{ fontSize: 18 }}>{fmt(soldes.dime_a_verser)}</div>
          </div>
          <button className="sb-btn sb-btn-emerald" onClick={() => ouvrirGeste("dime")} disabled={soldes.dime_a_verser <= 0}>
            <HandCoins size={14} /> {t("caisse.verserDime")}
          </button>
        </div>
        <button className="sb-btn sb-btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => ouvrirGeste("apport")}>
          <ArrowDownToLine size={14} /> {t("caisse.apportFonds")}
        </button>
        <button className="sb-btn sb-btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => ouvrirGeste("prelevement")}>
          <ArrowUpFromLine size={14} /> {t("caisse.prelevementPersonnel")}
        </button>
      </div>

      {geste && (
        <div className="sb-modal-overlay" onClick={() => setGeste(null)}>
          <div className="sb-card" style={{ width: 380, maxWidth: "95vw" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div className="sb-section-title" style={{ margin: 0 }}>
                {geste === "apport" ? t("caisse.apportFonds") : geste === "prelevement" ? t("caisse.prelevementPersonnel") : t("caisse.verserDime")}
              </div>
              <button onClick={() => setGeste(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={16} />
              </button>
            </div>

            <div className="sb-field" style={{ marginBottom: 14 }}>
              <label>{t("caisse.montantLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={1}
                max={geste === "prelevement" ? soldes.marge_disponible : geste === "dime" ? soldes.dime_a_verser : undefined}
                value={gesteMontant}
                onChange={(e) => setGesteMontant(e.target.value)}
              />
              {geste === "prelevement" && (
                <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("caisse.margeDisponibleHint", { montant: fmt(soldes.marge_disponible) })}</p>
              )}
            </div>
            <div className="sb-field" style={{ marginBottom: 16 }}>
              <label>{t("caisse.noteLabel")}</label>
              <input className="sb-input" value={gesteNote} onChange={(e) => setGesteNote(e.target.value)} />
            </div>

            {gesteError && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{gesteError}</p>}

            <button
              className="sb-btn sb-btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={validerGeste}
              disabled={gesteSaving || !gesteMontant || Number(gesteMontant) <= 0}
            >
              {gesteSaving ? t("caisse.enregistrement") : t("caisse.confirmer")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
