"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Page complète "Annuler la dépense" — une dépense n'est jamais
// modifiable ni supprimable (voir supabase-caisse-depenses-migration.sql,
// annuler_depense()) : cette page crée l'écriture inverse exacte, motif
// obligatoire, qui remet l'argent sur la ligne d'origine.
export default function AnnulerDepensePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = "/tresorerie/caisse/depenses";

  const [depense, setDepense] = useState(undefined);
  const [motif, setMotif] = useState("");
  const [cle] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("caisse_depenses")
      .select("*")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .eq("sens", "sortie")
      .maybeSingle()
      .then(({ data }) => setDepense(data || null));
  }, [business?.id, params.id]);

  const dirty = motif.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    if (!motif.trim()) return;
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("annuler_depense", {
      p_depense_id: depense.id,
      p_motif: motif.trim(),
      p_cle_idempotence: cle,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (depense === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (depense === null) return <p className="sb-sub">{t("depenses.notFound")}</p>;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("depenses.annulerTitle")} subtitle={depense.libelle} backLabel={t("common.retour")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 440 }}>
        <p className="sb-sub" style={{ margin: "0 0 16px" }}>{t("depenses.annulerSub", { montant: fmt(depense.montant) })}</p>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("depenses.motifLabel")}</label>
          <input className="sb-input" value={motif} onChange={(e) => setMotif(e.target.value)} />
        </div>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}
        <button className="sb-btn sb-btn-primary sb-form-submit" onClick={valider} disabled={saving || !motif.trim()}>
          {saving ? t("depenses.enregistrement") : t("depenses.confirmerAnnulation")}
        </button>
      </div>
    </div>
  );
}
