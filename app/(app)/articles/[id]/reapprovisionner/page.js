"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

// Remplace l'ancienne modale "Réapprovisionner" de app/(app)/articles/
// [id]/page.js — chemin historique, uniquement quand module_achats_actif
// est faux (sinon le bouton de la fiche pointe directement vers
// app/(app)/achats/nouvelle?article=<id>, déjà une page complète).
export default function ReapprovisionnerArticlePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/articles/${params.id}`;

  const [article, setArticle] = useState(undefined);
  const [quantite, setQuantite] = useState("");
  const [prixAchat, setPrixAchat] = useState("");
  const [fraisAnnexes, setFraisAnnexes] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (business?.module_achats_actif) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [business, router]);

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("articles")
      .select("*")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => {
        setArticle(data || null);
        if (data) {
          setPrixAchat(String(data.prix_achat));
          setFraisAnnexes(String(data.frais_annexes || 0));
        }
      });
  }, [business?.id, params.id]);

  const dirty = quantite !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    const qte = Number(quantite);
    if (!qte || qte < 1) return;
    setErreur("");
    setSaving(true);
    const { error } = await supabase.from("reappros").insert({
      business_id: business.id,
      article_id: params.id,
      quantite: qte,
      prix_achat: Number(prixAchat) || 0,
      frais_annexes: Number(fraisAnnexes) || 0,
    });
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
    <div>
      <FormPageHeader title={t("articles.reapproModalTitle")} subtitle={tronquerMilieuNom(article.nom)} backLabel={t("articles.backToFiche")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("articles.quantiteAjouteeLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.quantitePlaceholder")}
            type="number"
            min={1}
            value={quantite}
            onChange={(e) => setQuantite(e.target.value)}
          />
        </div>
        <div style={{ marginBottom: 14 }}>
          <PrixAchatConvertible
            t={t}
            label={t("articles.coutLotPrixAchatLabel")}
            placeholder={t("articles.prixAchatPlaceholder")}
            value={prixAchat}
            onValueChange={setPrixAchat}
            tauxDefaut={business?.taux_change_valeur}
            deviseDefaut={business?.taux_change_devise}
          />
        </div>
        <div className="sb-field" style={{ marginBottom: 10 }}>
          <label>{t("articles.coutLotFraisAnnexesLabel")}</label>
          <input
            className="sb-input"
            placeholder={t("articles.fraisAnnexesPlaceholder")}
            type="number"
            value={fraisAnnexes}
            onChange={(e) => setFraisAnnexes(e.target.value)}
          />
        </div>
        <p style={{ fontSize: 11, color: "var(--muted)", margin: "0 0 14px" }}>{t("articles.reapproNote")}</p>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}
        <button className="sb-btn sb-btn-emerald" style={{ width: "100%", justifyContent: "center" }} onClick={valider} disabled={saving || !quantite}>
          <CheckCircle2 size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("articles.confirmerReappro")}
        </button>
      </div>
    </div>
  );
}
