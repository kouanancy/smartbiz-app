"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";

// Remplace le formulaire "Nouveau fournisseur" auparavant affiché en
// ligne sur app/(app)/achats/fournisseurs/page.js — même logique
// d'enregistrement, en page complète (demande explicite, au même titre
// que la modification d'un fournisseur).
export default function NouveauFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [form, setForm] = useState({ nom: "", telephone: "", pays: "", notes: "" });
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  const dirty = form.nom !== "" || form.telephone !== "" || form.pays !== "" || form.notes !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/achats/fournisseurs");
  }

  async function enregistrer() {
    if (!form.nom.trim()) return;
    setSaving(true);
    setErreur("");
    const { error } = await supabase.from("fournisseurs").insert({
      business_id: business.id,
      nom: form.nom.trim(),
      telephone: form.telephone.trim() || null,
      pays: form.pays.trim() || null,
      notes: form.notes.trim() || null,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push("/achats/fournisseurs");
  }

  return (
    <div>
      <FormPageHeader title={t("fournisseurs.nouveau")} backLabel={t("fournisseurs.backToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 440 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("fournisseurs.nomLabel")}</label>
          <ClearableInput
            placeholder={t("fournisseurs.nomPlaceholder")}
            value={form.nom}
            onChange={(e) => setForm({ ...form, nom: e.target.value })}
            clearLabel={t("common.clearField")}
          />
        </div>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("fournisseurs.telephoneLabel")}</label>
          <input className="sb-input" value={form.telephone} onChange={(e) => setForm({ ...form, telephone: e.target.value })} />
        </div>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("fournisseurs.paysLabel")}</label>
          <input className="sb-input" value={form.pays} onChange={(e) => setForm({ ...form, pays: e.target.value })} />
        </div>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("fournisseurs.notesLabel")}</label>
          <textarea className="sb-input" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}
        <button className="sb-btn sb-btn-emerald" style={{ width: "100%", justifyContent: "center" }} onClick={enregistrer} disabled={saving || !form.nom.trim()}>
          <CheckCircle2 size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("fournisseurs.enregistrer")}
        </button>
      </div>
    </div>
  );
}
