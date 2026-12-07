"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Créer une fiche d'inventaire" de
// app/(app)/inventaire/page.js — logique identique (choix du périmètre,
// creer_inventaire()), en page complète.
export default function NouvelInventairePage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [categories, setCategories] = useState([]);
  const [perimetre, setPerimetre] = useState("toutes");
  const [categoriesChoisies, setCategoriesChoisies] = useState([]);
  const [creationEnCours, setCreationEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id) return;
    supabase.from("categories").select("*").eq("business_id", business.id).order("nom").then(({ data }) => setCategories(data || []));
  }, [business?.id]);

  const dirty = perimetre !== "toutes" || categoriesChoisies.length > 0;

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/inventaire");
  }

  function toggleCategorie(id) {
    setCategoriesChoisies((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  async function creerInventaire() {
    if (perimetre === "categories" && categoriesChoisies.length === 0) {
      setErreur(t("inventaire.choisirCategorieError"));
      return;
    }
    setCreationEnCours(true);
    setErreur("");
    const { data, error } = await supabase
      .rpc("creer_inventaire", { p_categorie_ids: perimetre === "toutes" ? null : categoriesChoisies })
      .single();
    if (error || !data) {
      setErreur(error?.message || t("inventaire.creationError"));
      setCreationEnCours(false);
      return;
    }
    router.push(`/inventaire/${data.id}`);
  }

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("inventaire.nouvelInventaireModalTitle")} backLabel={t("inventaire.backToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 440 }}>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 14px" }}>{t("inventaire.nouvelInventaireModalSub")}</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
            <input type="radio" checked={perimetre === "toutes"} onChange={() => setPerimetre("toutes")} />
            {t("inventaire.perimetreToutes")}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
            <input type="radio" checked={perimetre === "categories"} onChange={() => setPerimetre("categories")} />
            {t("inventaire.perimetreCategories")}
          </label>

          {perimetre === "categories" && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, paddingLeft: 24 }}>
              {categories.length === 0 ? (
                <p style={{ fontSize: 12.5, color: "var(--muted)" }}>{t("inventaire.aucuneCategorie")}</p>
              ) : (
                categories.map((c) => (
                  <label
                    key={c.id}
                    className={`sb-badge ${categoriesChoisies.includes(c.id) ? "sb-badge-emerald" : ""}`}
                    style={{ cursor: "pointer", border: categoriesChoisies.includes(c.id) ? undefined : "1px solid var(--line)" }}
                  >
                    <input
                      type="checkbox"
                      checked={categoriesChoisies.includes(c.id)}
                      onChange={() => toggleCategorie(c.id)}
                      style={{ display: "none" }}
                    />
                    {c.nom}
                  </label>
                ))
              )}
            </div>
          )}

          {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: 0 }}>{erreur}</p>}
          <button className="sb-btn sb-btn-emerald" style={{ justifyContent: "center" }} onClick={creerInventaire} disabled={creationEnCours}>
            <CheckCircle2 size={14} /> {creationEnCours ? t("inventaire.creationEnCours") : t("inventaire.confirmerCreation")}
          </button>
        </div>
      </div>
    </div>
  );
}
