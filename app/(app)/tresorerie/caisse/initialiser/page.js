"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Initialiser" de components/CaisseSection.js
// — logique identique (initialiser_caisse()), en page complète.
export default function InitialiserCaissePage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [form, setForm] = useState({ date: new Date().toISOString().slice(0, 10), fonds: "", marge: "", dime: "", dimeActive: true, tauxDime: "10" });
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/tresorerie");
  }, [business, router]);

  const dirty = form.fonds !== "" || form.marge !== "" || form.dime !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/tresorerie");
  }

  async function valider() {
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("initialiser_caisse", {
      p_business_id: business.id,
      p_date_depart: form.date,
      p_solde_fonds: Number(form.fonds) || 0,
      p_solde_marge: Number(form.marge) || 0,
      p_solde_dime: Number(form.dime) || 0,
      p_dime_active: form.dimeActive,
      p_taux_dime: (Number(form.tauxDime) || 0) / 100,
    });
    setSaving(false);
    if (error) {
      setErreur(t("caisse.erreurGenerique", { message: error.message }));
      return;
    }
    router.push("/tresorerie");
  }

  return (
    <div>
      <FormPageHeader title={t("caisse.initialiser")} backLabel={t("common.retour")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 14px" }}>{t("caisse.initialiserSub")}</p>

        <div className="sb-field" style={{ marginBottom: 12 }}>
          <label>{t("caisse.dateDepartLabel")}</label>
          <input
            className="sb-input"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
          <div className="sb-field" style={{ flex: 1, minWidth: 120 }}>
            <label>{t("caisse.soldeFondsLabel")}</label>
            <input className="sb-input" type="number" value={form.fonds} onChange={(e) => setForm({ ...form, fonds: e.target.value })} />
          </div>
          <div className="sb-field" style={{ flex: 1, minWidth: 120 }}>
            <label>{t("caisse.soldeMargeLabel")}</label>
            <input className="sb-input" type="number" value={form.marge} onChange={(e) => setForm({ ...form, marge: e.target.value })} />
          </div>
        </div>
        <div className="sb-field" style={{ marginBottom: 12 }}>
          <label>{t("caisse.soldeDimeLabel")}</label>
          <input className="sb-input" type="number" value={form.dime} onChange={(e) => setForm({ ...form, dime: e.target.value })} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <input
            id="caisse-dime-active"
            type="checkbox"
            checked={form.dimeActive}
            onChange={(e) => setForm({ ...form, dimeActive: e.target.checked })}
          />
          <label htmlFor="caisse-dime-active" style={{ fontSize: 13 }}>{t("caisse.dimeActiveLabel")}</label>
        </div>
        {form.dimeActive && (
          <div className="sb-field" style={{ marginBottom: 14 }}>
            <label>{t("caisse.tauxDimeLabel")}</label>
            <input
              className="sb-input"
              type="number"
              min={0}
              max={100}
              value={form.tauxDime}
              onChange={(e) => setForm({ ...form, tauxDime: e.target.value })}
            />
          </div>
        )}

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button className="sb-btn sb-btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={valider} disabled={saving || !form.date}>
          {saving ? t("caisse.enregistrement") : t("caisse.initialiser")}
        </button>
      </div>
    </div>
  );
}
