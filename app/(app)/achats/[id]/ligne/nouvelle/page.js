"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { UNITES } from "@/lib/constants";
import FormPageHeader from "@/components/FormPageHeader";
import ArticleSelect from "@/components/ArticleSelect";
import ArticleDuplicateSuggestions from "@/components/ArticleDuplicateSuggestions";
import ClearableInput from "@/components/ClearableInput";
import ImageUploadField from "@/components/ImageUploadField";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

const LIGNE_VIDE = {
  mode: "existant",
  articleId: "",
  nom: "",
  categorieId: "",
  unite: "unite",
  imageUrl: "",
  quantite: "1",
  coutUnitaire: "",
  fraisAnnexes: "",
};

// Remplace l'ancienne modale "Ajouter une ligne" de app/(app)/achats/
// [id]/page.js — logique et contrôles de saisie identiques (voir
// ajouterLigne() ci-dessous).
export default function NouvelleLigneReceptionPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const retourUrl = `/achats/${params.id}`;

  const [reception, setReception] = useState(undefined);
  const [lignes, setLignes] = useState([]);
  const [articles, setArticles] = useState([]);
  const [tousLesArticles, setTousLesArticles] = useState([]);
  const [categories, setCategories] = useState([]);

  const [ligneForm, setLigneForm] = useState(LIGNE_VIDE);
  const [ligneError, setLigneError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [receptionRes, lignesRes, articlesRes, tousArticlesRes, categoriesRes] = await Promise.all([
        supabase.from("receptions").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("reception_lignes").select("nom_nouvel_article, article_id").eq("reception_id", params.id),
        supabase.from("articles").select("id, nom, code, unite, prix_achat, image_url").eq("business_id", business.id).eq("actif", true).order("nom"),
        supabase.from("articles").select("id, nom, code, unite, image_url, stock, actif").eq("business_id", business.id).order("nom"),
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
      ]);
      if (!active) return;
      setReception(receptionRes.data || null);
      setLignes(lignesRes.data || []);
      setArticles(articlesRes.data || []);
      setTousLesArticles(tousArticlesRes.data || []);
      setCategories(categoriesRes.data || []);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  const dirty =
    ligneForm.articleId !== "" || ligneForm.nom.trim() !== "" || ligneForm.coutUnitaire !== "" || ligneForm.fraisAnnexes !== "" || ligneForm.quantite !== "1";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function ajouterLigne() {
    const qte = Number(ligneForm.quantite);
    const cout = Number(ligneForm.coutUnitaire) || 0;
    if (!qte || qte <= 0) {
      setLigneError(t("achats.quantiteInvalideError"));
      return;
    }
    if (ligneForm.mode === "existant" && !ligneForm.articleId) {
      setLigneError(t("achats.articleRequisError"));
      return;
    }
    if (ligneForm.mode === "nouveau" && !ligneForm.nom.trim()) {
      setLigneError(t("achats.nomNouvelArticleRequiredError"));
      return;
    }

    const payload = {
      reception_id: params.id,
      quantite: qte,
      cout_unitaire: cout,
      frais_annexes: reception.frais_groupes ? 0 : Number(ligneForm.fraisAnnexes) || 0,
    };
    if (ligneForm.mode === "existant") {
      payload.article_id = ligneForm.articleId;
    } else {
      payload.nom_nouvel_article = ligneForm.nom.trim();
      payload.categorie_id = ligneForm.categorieId || null;
      payload.unite = ligneForm.unite || "unite";
      payload.image_url = ligneForm.imageUrl || null;
    }

    setSaving(true);
    const { error } = await supabase.from("reception_lignes").insert(payload);
    setSaving(false);
    if (error) {
      setLigneError(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (reception === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (reception === null) return <p className="sb-sub">{t("achats.detailNotFound")}</p>;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("achats.ajoutLigneModalTitle")} subtitle={reception.numero} backLabel={t("achats.backToReception")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div className="sb-toggle-group" style={{ margin: "0 0 14px" }}>
          <button className={`sb-toggle-item${ligneForm.mode === "existant" ? " active" : ""}`} onClick={() => setLigneForm({ ...LIGNE_VIDE, mode: "existant" })}>
            {t("achats.modeArticleExistant")}
          </button>
          <button className={`sb-toggle-item${ligneForm.mode === "nouveau" ? " active" : ""}`} onClick={() => setLigneForm({ ...LIGNE_VIDE, mode: "nouveau" })}>
            {t("achats.modeNouvelArticle")}
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {ligneForm.mode === "existant" ? (
            <div className="sb-field">
              <label>{t("nouvelle.articleLabel")}</label>
              <ArticleSelect
                articles={articles}
                value={ligneForm.articleId}
                onChange={(id) => setLigneForm({ ...ligneForm, articleId: id })}
                isDisabled={() => false}
                placeholder={t("nouvelle.selectArticle")}
                emptyLabel={t("common.aucunResultatArticle")}
                getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)}`}
              />
            </div>
          ) : (
            <>
              <div className="sb-field">
                <label>{t("articles.nomLabel")}</label>
                <ClearableInput
                  placeholder={t("articles.nomPlaceholder")}
                  value={ligneForm.nom}
                  onChange={(e) => setLigneForm({ ...ligneForm, nom: e.target.value })}
                  clearLabel={t("common.clearField")}
                />
                <ArticleDuplicateSuggestions
                  query={ligneForm.nom}
                  articles={tousLesArticles}
                  autresNoms={lignes.filter((l) => !l.article_id).map((l) => l.nom_nouvel_article)}
                  onSelect={(a) => setLigneForm({ ...LIGNE_VIDE, mode: "existant", articleId: a.id, quantite: ligneForm.quantite, coutUnitaire: ligneForm.coutUnitaire, fraisAnnexes: ligneForm.fraisAnnexes })}
                  t={t}
                />
              </div>
              <div className="sb-form-grid">
                <div className="sb-field">
                  <label>{t("articles.categorieLabel")}</label>
                  <select className="sb-input" value={ligneForm.categorieId} onChange={(e) => setLigneForm({ ...ligneForm, categorieId: e.target.value })}>
                    <option value="">{t("common.sansCategorie")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.nom}</option>
                    ))}
                  </select>
                </div>
                <div className="sb-field">
                  <label>{t("articles.uniteLabel")}</label>
                  <select className="sb-input" value={ligneForm.unite} onChange={(e) => setLigneForm({ ...ligneForm, unite: e.target.value })}>
                    {UNITES.map((u) => (
                      <option key={u} value={u}>{uniteLabel(u)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <ImageUploadField
                label={t("articles.photoLabel")}
                businessId={business.id}
                value={ligneForm.imageUrl}
                onChange={(url) => setLigneForm((f) => ({ ...f, imageUrl: url }))}
              />
            </>
          )}

          <div className="sb-form-grid">
            <div className="sb-field">
              <label>{t("achats.quantiteLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={1}
                value={ligneForm.quantite}
                onChange={(e) => setLigneForm({ ...ligneForm, quantite: e.target.value })}
              />
            </div>
            <PrixAchatConvertible
              t={t}
              label={t("achats.coutUnitaireLabel")}
              placeholder={t("articles.prixAchatPlaceholder")}
              value={ligneForm.coutUnitaire}
              onValueChange={(v) => setLigneForm({ ...ligneForm, coutUnitaire: v })}
              tauxDefaut={business?.taux_change_valeur}
              deviseDefaut={business?.taux_change_devise}
            />
          </div>

          {!reception.frais_groupes && (
            <div className="sb-field">
              <label>{t("achats.fraisAnnexesLigneLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={0}
                placeholder={t("articles.fraisAnnexesPlaceholder")}
                value={ligneForm.fraisAnnexes}
                onChange={(e) => setLigneForm({ ...ligneForm, fraisAnnexes: e.target.value })}
              />
            </div>
          )}

          {ligneError && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0 }}>{ligneError}</p>}
          <button className="sb-btn sb-btn-emerald" style={{ justifyContent: "center" }} onClick={ajouterLigne} disabled={saving}>
            <CheckCircle2 size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("achats.confirmerAjoutLigne")}
          </button>
        </div>
      </div>
    </div>
  );
}
