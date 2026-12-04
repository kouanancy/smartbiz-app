"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import { UNITES } from "@/lib/constants";
import { supabase } from "@/lib/supabaseClient";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";
import ImageUploadField from "@/components/ImageUploadField";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

const EMPTY_FORM = {
  nom: "",
  categorie_id: "",
  unite: "unite",
  prix_achat: "",
  frais_annexes: "",
  prix_vente: "",
  stock: "",
  seuil: "3",
  image_url: "",
  propose_en_ligne: true,
};

// Remplace le formulaire "Nouvel article" auparavant affiché en ligne sur
// app/(app)/articles/page.js — même logique d'enregistrement, en page
// complète (demande explicite, au même titre que la modification).
// Uniquement accessible quand module_achats_actif est faux : une fois le
// module Achats actif, un article se crée exclusivement via une
// réception (voir app/(app)/achats/[id]/ligne/nouvelle).
export default function NouvelArticlePage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);

  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (business?.module_achats_actif) router.replace("/articles");
  }, [business, router]);

  useEffect(() => {
    if (!business?.id) return;
    supabase.from("categories").select("*").eq("business_id", business.id).order("nom").then(({ data }) => setCategories(data || []));
  }, [business?.id]);

  const dirty = Object.keys(EMPTY_FORM).some((k) => form[k] !== EMPTY_FORM[k]);

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/articles");
  }

  async function enregistrer() {
    if (!form.nom || !form.prix_vente) return;
    setSaving(true);
    setErreur("");
    const { error } = await supabase.from("articles").insert({
      business_id: business.id,
      nom: form.nom,
      categorie_id: form.categorie_id || null,
      unite: form.unite || "unite",
      prix_achat: Number(form.prix_achat) || 0,
      frais_annexes: Number(form.frais_annexes) || 0,
      prix_vente: Number(form.prix_vente) || 0,
      stock: Math.max(0, Number(form.stock) || 0),
      seuil: Number(form.seuil) || 3,
      image_url: form.image_url || null,
      propose_en_ligne: form.propose_en_ligne,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push("/articles");
  }

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("articles.newArticle")} backLabel={t("articles.backToList")} onBack={revenir} />

      <div className="sb-card sb-form-grid" style={{ maxWidth: 560 }}>
        <div className="sb-field" style={{ gridColumn: "1 / 3" }}>
          <label>{t("articles.nomLabel")}</label>
          <ClearableInput
            placeholder={t("articles.nomPlaceholder")}
            value={form.nom}
            onChange={(e) => setForm({ ...form, nom: e.target.value })}
            clearLabel={t("common.clearField")}
          />
        </div>
        <div className="sb-field">
          <label>{t("articles.categorieLabel")}</label>
          <select className="sb-input" value={form.categorie_id} onChange={(e) => setForm({ ...form, categorie_id: e.target.value })}>
            <option value="">{t("common.sansCategorie")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.nom}</option>
            ))}
          </select>
        </div>
        <div className="sb-field">
          <label>{t("articles.uniteLabel")}</label>
          <select className="sb-input" value={form.unite} onChange={(e) => setForm({ ...form, unite: e.target.value })}>
            {UNITES.map((u) => (
              <option key={u} value={u}>{uniteLabel(u)}</option>
            ))}
          </select>
        </div>
        <div className="sb-field">
          <label>{t("articles.stockInitialLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.stockInitialPlaceholder")}
            type="number"
            min={0}
            value={form.stock}
            onChange={(e) => setForm({ ...form, stock: e.target.value })}
          />
        </div>
        <PrixAchatConvertible
          t={t}
          label={t("articles.prixAchatLabel")}
          placeholder={t("articles.prixAchatPlaceholder")}
          value={form.prix_achat}
          onValueChange={(v) => setForm({ ...form, prix_achat: v })}
          tauxDefaut={business?.taux_change_valeur}
          deviseDefaut={business?.taux_change_devise}
        />
        <div className="sb-field">
          <label>{t("articles.fraisAnnexesLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.fraisAnnexesPlaceholder")}
            type="number"
            value={form.frais_annexes}
            onChange={(e) => setForm({ ...form, frais_annexes: e.target.value })}
          />
        </div>
        <div className="sb-field">
          <label>{t("articles.prixVenteLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.prixVentePlaceholder")}
            type="number"
            value={form.prix_vente}
            onChange={(e) => setForm({ ...form, prix_vente: e.target.value })}
          />
        </div>
        <div className="sb-field">
          <label>{t("articles.seuilLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.seuilPlaceholder")}
            type="number"
            value={form.seuil}
            onChange={(e) => setForm({ ...form, seuil: e.target.value })}
          />
        </div>
        {business?.module_boutique_en_ligne_actif && (
          <label style={{ gridColumn: "1 / 3", display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={form.propose_en_ligne}
              onChange={(e) => setForm({ ...form, propose_en_ligne: e.target.checked })}
            />
            {t("articles.proposeEnLigneLabel")}
          </label>
        )}
        <div style={{ gridColumn: "1 / 3" }}>
          <ImageUploadField
            label={t("articles.photoLabel")}
            businessId={business.id}
            value={form.image_url}
            onChange={(url) => setForm((f) => ({ ...f, image_url: url }))}
          />
        </div>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0, gridColumn: "1 / 3" }}>{erreur}</p>}
        <button
          className="sb-btn sb-btn-emerald"
          style={{ gridColumn: "1 / 3", justifyContent: "center" }}
          onClick={enregistrer}
          disabled={saving || !form.nom || !form.prix_vente}
        >
          {saving ? t("commandesFournisseurs.enregistrement") : t("articles.addSubmit")}
        </button>
      </div>
    </div>
  );
}
