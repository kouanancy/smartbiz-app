"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { UNITES } from "@/lib/constants";
import FormPageHeader from "@/components/FormPageHeader";
import ClearableInput from "@/components/ClearableInput";
import ImageUploadField from "@/components/ImageUploadField";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

// Remplace l'ancienne modale "Modifier l'article" de app/(app)/articles/
// [id]/page.js — logique et contrôles de saisie identiques (voir
// validerEdition() ci-dessous), y compris le verrouillage du coût d'achat
// une fois le module Achats actif.
export default function ModifierArticlePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const moduleAchatsActif = !!business?.module_achats_actif;
  const retourUrl = `/articles/${params.id}`;

  const [article, setArticle] = useState(undefined);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(null);
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [articleRes, categoriesRes] = await Promise.all([
        supabase.from("articles").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
      ]);
      if (!active) return;
      setArticle(articleRes.data || null);
      setCategories(categoriesRes.data || []);
      if (articleRes.data) {
        const a = articleRes.data;
        setForm({
          nom: a.nom,
          categorie_id: a.categorie_id || "",
          unite: a.unite || "unite",
          prix_achat: String(a.prix_achat),
          frais_annexes: String(a.frais_annexes || 0),
          prix_vente: a.prix_vente != null ? String(a.prix_vente) : "",
          stock: String(a.stock),
          seuil: String(a.seuil),
          image_url: a.image_url || "",
        });
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  const dirty =
    !!article &&
    !!form &&
    (form.nom !== article.nom ||
      form.categorie_id !== (article.categorie_id || "") ||
      form.unite !== (article.unite || "unite") ||
      form.prix_achat !== String(article.prix_achat) ||
      form.frais_annexes !== String(article.frais_annexes || 0) ||
      form.prix_vente !== (article.prix_vente != null ? String(article.prix_vente) : "") ||
      form.stock !== String(article.stock) ||
      form.seuil !== String(article.seuil) ||
      form.image_url !== (article.image_url || ""));

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function enregistrer() {
    if (!form.nom.trim()) {
      setErreur(t("articles.nomRequiredError"));
      return;
    }
    setSaving(true);
    setErreur("");
    const { error } = await supabase
      .from("articles")
      .update({
        nom: form.nom.trim(),
        categorie_id: form.categorie_id || null,
        unite: form.unite || "unite",
        ...(moduleAchatsActif ? {} : { prix_achat: Number(form.prix_achat) || 0, frais_annexes: Number(form.frais_annexes) || 0 }),
        prix_vente: form.prix_vente.trim() === "" ? null : Number(form.prix_vente),
        stock: Math.max(0, Number(form.stock) || 0),
        seuil: Number(form.seuil) || 3,
        image_url: form.image_url.trim() || null,
      })
      .eq("id", params.id);
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (article === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (article === null) return <p className="sb-sub">{t("articles.detailNotFound")}</p>;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("articles.editModalTitle")} subtitle={article.nom} backLabel={t("articles.backToFiche")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="sb-field">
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

          {moduleAchatsActif ? (
            <div className="sb-field">
              <label>{t("articles.coutRevientLabel")}</label>
              <input className="sb-input" value={fmt(article.prix_achat + (article.frais_annexes || 0))} disabled />
              <p style={{ fontSize: 11, color: "var(--muted)", margin: "4px 2px 0" }}>{t("articles.coutAchatVerrouilleNote")}</p>
            </div>
          ) : (
            <>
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
            </>
          )}

          <div className="sb-field">
            <label>{t("articles.prixVenteLabel")}</label>
            <input
              className="sb-input"
              placeholder={t("articles.prixVentePlaceholder")}
              type="number"
              value={form.prix_vente}
              onChange={(e) => setForm({ ...form, prix_vente: e.target.value })}
            />
            <p style={{ fontSize: 11, color: "var(--muted)", margin: "4px 2px 0" }}>{t("articles.prixVenteVideNote")}</p>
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
          <div className="sb-field">
            <label>{t("articles.stockActuelLabel")}</label>
            <input
              className="sb-input"
              placeholder={t("articles.stockActuelPlaceholder")}
              type="number"
              min={0}
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
            <p style={{ fontSize: 11, color: "var(--muted)", margin: 0 }}>{t("articles.stockActuelNote")}</p>
          </div>
          <ImageUploadField
            label={t("articles.photoLabel")}
            businessId={business.id}
            value={form.image_url}
            onChange={(url) => setForm((f) => ({ ...f, image_url: url }))}
          />
          {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0 }}>{erreur}</p>}
          <button className="sb-btn sb-btn-emerald" style={{ justifyContent: "center" }} onClick={enregistrer} disabled={saving}>
            {saving ? t("commandesFournisseurs.enregistrement") : t("articles.saveEdits")}
          </button>
        </div>
      </div>
    </div>
  );
}
