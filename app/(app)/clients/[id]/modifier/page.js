"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";

const normalizeTel = (tel) => (tel || "").replace(/\D/g, "");

// Remplace l'ancienne modale "Modifier le client" de app/(app)/clients/
// [id]/page.js — logique et contrôle de doublon téléphone identiques.
export default function ModifierClientPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/clients/${params.id}`;

  const [client, setClient] = useState(undefined);
  const [clientsPourDoublon, setClientsPourDoublon] = useState([]);
  const [form, setForm] = useState(null);
  const [erreurTel, setErreurTel] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [clientRes, clientsRes] = await Promise.all([
        supabase.from("clients").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("clients").select("id,nom,telephone").eq("business_id", business.id),
      ]);
      if (!active) return;
      setClient(clientRes.data || null);
      setClientsPourDoublon(clientsRes.data || []);
      if (clientRes.data) {
        const c = clientRes.data;
        setForm({ nom: c.nom || "", adresse: c.adresse || "", email: c.email || "", telephone: c.telephone || "" });
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  const dirty =
    !!client &&
    !!form &&
    (form.nom !== (client.nom || "") ||
      form.adresse !== (client.adresse || "") ||
      form.email !== (client.email || "") ||
      form.telephone !== (client.telephone || ""));

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  function trouverDoublonTelephone(telephone) {
    const norm = normalizeTel(telephone);
    if (!norm) return null;
    return clientsPourDoublon.find((c) => c.id !== client.id && normalizeTel(c.telephone) === norm) || null;
  }

  async function valider(e) {
    e.preventDefault();
    if (!form.telephone.trim()) {
      setErreurTel(true);
      return;
    }
    setErreurTel(false);

    const telephoneChange = normalizeTel(form.telephone) !== normalizeTel(client.telephone || "");
    if (telephoneChange) {
      const doublon = trouverDoublonTelephone(form.telephone);
      if (doublon) {
        setErreur(t("clients.duplicatePhoneNoPrefix", { nom: doublon.nom || t("clients.autreClientCap") }));
        return;
      }
    }

    const { error } = await supabase
      .from("clients")
      .update({
        nom: form.nom.trim(),
        adresse: form.adresse.trim() || null,
        email: form.email.trim() || null,
        telephone: form.telephone.trim(),
      })
      .eq("id", client.id);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (client === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (client === null) return <p className="sb-sub">{t("clients.detailNotFound")}</p>;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("clients.editModalTitle")} subtitle={client.nom} backLabel={t("clients.detailBackToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <form onSubmit={valider} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="sb-field">
            <label>{t("clients.nomLabel")}</label>
            <ClearableInput
              placeholder={t("clients.nomPlaceholder")}
              value={form.nom}
              onChange={(e) => setForm({ ...form, nom: e.target.value })}
              clearLabel={t("common.clearField")}
            />
          </div>
          <div className="sb-field">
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
          {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0 }}>{erreur}</p>}
          <button className="sb-btn sb-btn-emerald" type="submit" style={{ justifyContent: "center" }}>
            <CheckCircle2 size={14} /> {t("clients.saveEdits")}
          </button>
        </form>
      </div>
    </div>
  );
}
