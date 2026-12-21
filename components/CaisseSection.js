"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, HandCoins, PiggyBank, Receipt } from "lucide-react";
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
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [chargement, setChargement] = useState(true);
  const [reglages, setReglages] = useState(null);
  const [soldes, setSoldes] = useState(SOLDES_VIDES);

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

  if (chargement) return null;

  if (!reglages) {
    return (
      <div className="sb-card" style={{ marginBottom: 20 }}>
        <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <PiggyBank size={15} /> {t("caisse.title")}
        </div>
        <p className="sb-sub" style={{ margin: "4px 0 14px" }}>{t("caisse.nonInitialiseeTexte")}</p>
        <button className="sb-btn sb-btn-primary" onClick={() => router.push("/tresorerie/caisse/initialiser")}>
          {t("caisse.initialiser")}
        </button>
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
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/tresorerie/caisse/depenses" className="sb-btn sb-btn-ghost">
            {t("depenses.voirDepenses")} <ChevronRight size={14} />
          </Link>
          <Link href="/tresorerie/caisse" className="sb-btn sb-btn-ghost">
            {t("caisse.voirJournal")} <ChevronRight size={14} />
          </Link>
        </div>
      </div>

      <div className="sb-grid-stats sb-grid-stats-4" style={{ marginBottom: 14 }}>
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
          <button className="sb-btn sb-btn-emerald" onClick={() => router.push("/tresorerie/caisse/geste/dime")} disabled={soldes.dime_a_verser <= 0}>
            <HandCoins size={14} /> {t("caisse.verserDime")}
          </button>
        </div>
        <button className="sb-btn sb-btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => router.push("/tresorerie/caisse/geste/apport")}>
          <ArrowDownToLine size={14} /> {t("caisse.apportFonds")}
        </button>
        <button className="sb-btn sb-btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => router.push("/tresorerie/caisse/geste/prelevement")}>
          <ArrowUpFromLine size={14} /> {t("caisse.prelevementPersonnel")}
        </button>
        <button className="sb-btn sb-btn-ghost" style={{ flex: "0 0 auto" }} onClick={() => router.push("/tresorerie/caisse/depense/nouvelle")}>
          <Receipt size={14} /> {t("depenses.nouvelle")}
        </button>
      </div>
    </div>
  );
}
