"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";

// Remplace l'ancienne modale "Modifier le fournisseur" de
// app/(app)/achats/fournisseurs/[id]/page.js — logique identique.
export default function ModifierFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/fournisseurs/${params.id}`;

  const [fournisseur, setFournisseur] = useState(undefined);
  const [form, setForm] = useState(null);
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("fournisseurs")
      .select("*")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => {
        setFournisseur(data || null);
        if (data) setForm({ nom: data.nom, telephone: data.telephone || "", pays: data.pays || "", notes: data.notes || "" });
      });
  }, [business?.id, params.id]);

  const dirty =
    !!fournisseur &&
    !!form &&
    (form.nom !== fournisseur.nom ||
      form.telephone !== (fournisseur.telephone || "") ||
      form.pays !== (fournisseur.pays || "") ||
      form.notes !== (fournisseur.notes || ""));

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function enregistrer() {
    if (!form.nom.trim()) return;
    setSaving(true);
    setErreur("");
    const { error } = await supabase
      .from("fournisseurs")
      .update({
        nom: form.nom.trim(),
        telephone: form.telephone.trim() || null,
        pays: form.pays.trim() || null,
        notes: form.notes.trim() || null,
      })
      .eq("id", params.id);
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (fournisseur === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (fournisseur === null) return <p className="sb-sub">{t("fournisseurs.notFound")}</p>;

  return (
    <div>
      <FormPageHeader title={t("fournisseurs.modifier")} subtitle={fournisseur.nom} backLabel={t("fournisseurs.backToFiche")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 440 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("fournisseurs.nomLabel")}</label>
          <ClearableInput value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} clearLabel={t("common.clearField")} />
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
        <button className="sb-btn sb-btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={enregistrer} disabled={saving || !form.nom.trim()}>
          {saving ? t("commandesFournisseurs.enregistrement") : t("fournisseurs.enregistrer")}
        </button>
      </div>
    </div>
  );
}
