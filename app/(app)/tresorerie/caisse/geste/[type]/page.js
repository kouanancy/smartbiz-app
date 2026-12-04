"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

const SOLDES_VIDES = { fonds_roulement: 0, marge_reelle: 0, acomptes_attente: 0, dime_a_verser: 0, marge_disponible: 0 };
const TYPES_VALIDES = ["apport", "prelevement", "dime"];
const FN_PAR_TYPE = { apport: "caisse_apport_fonds", prelevement: "caisse_prelever_personnel", dime: "caisse_verser_dime" };

// Remplace l'ancienne modale "geste" (apport / prélèvement / dîme) de
// components/CaisseSection.js — logique identique (validerGeste()), en
// page complète unique paramétrée par le type de geste.
export default function GesteCaissePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const type = TYPES_VALIDES.includes(params.type) ? params.type : null;

  const [soldes, setSoldes] = useState(SOLDES_VIDES);
  const [montant, setMontant] = useState("");
  const [montantInitial, setMontantInitial] = useState("");
  const [note, setNote] = useState("");
  const [cle] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/tresorerie");
  }, [business, router]);

  useEffect(() => {
    if (!type) router.replace("/tresorerie");
  }, [type, router]);

  useEffect(() => {
    if (!business?.id) return;
    supabase
      .from("caisse_soldes")
      .select("*")
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => {
        const s = data || SOLDES_VIDES;
        setSoldes(s);
        const prefill = type === "dime" ? String(Math.max(0, s.dime_a_verser)) : "";
        setMontant(prefill);
        setMontantInitial(prefill);
      });
  }, [business?.id, type]);

  const titre = type === "apport" ? t("caisse.apportFonds") : type === "prelevement" ? t("caisse.prelevementPersonnel") : t("caisse.verserDime");
  const dirty = montant !== montantInitial || note.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/tresorerie");
  }

  async function valider() {
    const m = Number(montant);
    if (!m || m <= 0) return;
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc(FN_PAR_TYPE[type], {
      p_business_id: business.id,
      p_montant: m,
      p_note: note || null,
      p_cle_idempotence: cle,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push("/tresorerie");
  }

  if (!type) return null;

  return (
    <div>
      <FormPageHeader title={titre} backLabel={t("common.retour")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("caisse.montantLabel")}</label>
          <input
            className="sb-input"
            type="number"
            min={1}
            max={type === "prelevement" ? soldes.marge_disponible : type === "dime" ? soldes.dime_a_verser : undefined}
            value={montant}
            onChange={(e) => setMontant(e.target.value)}
          />
          {type === "prelevement" && (
            <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("caisse.margeDisponibleHint", { montant: fmt(soldes.marge_disponible) })}</p>
          )}
        </div>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("caisse.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button
          className="sb-btn sb-btn-primary"
          style={{ width: "100%", justifyContent: "center" }}
          onClick={valider}
          disabled={saving || !montant || Number(montant) <= 0}
        >
          {saving ? t("caisse.enregistrement") : t("caisse.confirmer")}
        </button>
      </div>
    </div>
  );
}
