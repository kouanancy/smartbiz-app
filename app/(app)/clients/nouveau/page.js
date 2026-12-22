"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";

const normalizeTel = (tel) => (tel || "").replace(/\D/g, "");

// Page complète "Nouveau client" (bouton de app/(app)/clients/page.js) —
// remplace l'ancien formulaire affiché en ligne sur la liste : logique de
// validation identique (téléphone obligatoire, doublon refusé).
export default function NouveauClientPage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = "/clients";

  const [clientsExistants, setClientsExistants] = useState([]);
  const [form, setForm] = useState({ nom: "", adresse: "", email: "", telephone: "" });
  const [erreurTel, setErreurTel] = useState(false);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id) return;
    supabase
      .from("clients")
      .select("id,nom,telephone")
      .eq("business_id", business.id)
      .then(({ data }) => setClientsExistants(data || []));
  }, [business?.id]);

  const dirty = form.nom.trim() !== "" || form.adresse.trim() !== "" || form.email.trim() !== "" || form.telephone.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  function trouverDoublonTelephone(telephone) {
    const norm = normalizeTel(telephone);
    if (!norm) return null;
    return clientsExistants.find((c) => normalizeTel(c.telephone) === norm) || null;
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.telephone.trim()) {
      setErreurTel(true);
      return;
    }
    setErreurTel(false);
    const doublon = trouverDoublonTelephone(form.telephone);
    if (doublon) {
      setMsg(t("clients.duplicatePhone", { nom: doublon.nom || t("clients.autreClient") }));
      return;
    }
    setMsg("");
    setSaving(true);
    const { error } = await supabase.from("clients").insert({
      business_id: business.id,
      nom: form.nom.trim(),
      telephone: form.telephone.trim(),
      adresse: form.adresse.trim() || null,
      email: form.email.trim() || null,
    });
    setSaving(false);
    if (error) {
      setMsg(t("common.error", { message: error.message }));
      return;
    }
    router.push(retourUrl);
  }

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("clients.newClient")} backLabel={t("common.retour")} onBack={revenir} />

      <form onSubmit={submit} className="sb-card sb-form-grid">
        <div className="sb-field" style={{ gridColumn: "1 / 3" }}>
          <label>{t("clients.nomLabel")}</label>
          <ClearableInput
            placeholder={t("clients.nomPlaceholder")}
            value={form.nom}
            onChange={(e) => setForm({ ...form, nom: e.target.value })}
            clearLabel={t("common.clearField")}
          />
        </div>
        <div className="sb-field" style={{ gridColumn: "1 / 3" }}>
          <label>{t("clients.adresseLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("clients.adressePlaceholder")}
            value={form.adresse}
            onChange={(e) => setForm({ ...form, adresse: e.target.value })}
          />
        </div>
        <div className="sb-field">
          <label>{t("clients.emailLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("clients.emailPlaceholder")}
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <div className="sb-field">
          <label>{t("clients.telephoneLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("clients.telephonePlaceholder")}
            value={form.telephone}
            onChange={(e) => {
              setForm({ ...form, telephone: e.target.value });
              if (erreurTel) setErreurTel(false);
            }}
            style={erreurTel ? { borderColor: "var(--coral)" } : undefined}
          />
          <p style={{ fontSize: 11, color: erreurTel ? "var(--coral)" : "var(--muted)", margin: "5px 2px 0" }}>
            {erreurTel ? t("clients.telephoneRequiredError") : t("clients.telephoneHint")}
          </p>
        </div>

        {msg && <p style={{ gridColumn: "1 / 3", fontSize: 12.5, color: "var(--coral)", margin: 0 }}>{msg}</p>}

        <button className="sb-btn sb-btn-emerald sb-form-submit" type="submit" style={{ gridColumn: "1 / 3" }} disabled={saving}>
          <CheckCircle2 size={14} /> {saving ? t("commandes.saving") : t("clients.saveClient")}
        </button>
      </form>
    </div>
  );
}
