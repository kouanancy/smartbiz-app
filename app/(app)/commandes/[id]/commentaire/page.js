"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

const LONGUEUR_MAX = 300;

// Même principe que .../remise/page.js : remplace l'édition du
// commentaire depuis le détail d'une commande déjà enregistrée. Accessible
// uniquement tant que la commande est en attente, jamais pour une commande
// boutique en ligne (garde ci-dessous, reflète commande.statut !==
// "en_attente" || estBoutiqueEnLigne masqué dans
// app/(app)/commandes/[id]/page.js) — au-delà, trg_verrouiller_commande_
// boutique_en_ligne (supabase-boutique-en-ligne-migration.sql) refuse de
// toute façon l'update, ce garde côté écran en tient lieu pour une commande
// livrée/annulée, qui reste elle modifiable en base par cette seule
// contrainte de boutique en ligne.
export default function CommentaireCommandePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [commentaire, setCommentaire] = useState("");
  const [commentaireVisible, setCommentaireVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("commandes")
      .select("id, numero, statut, source, commentaire, commentaire_visible")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => {
        setCommande(data || null);
        if (data) {
          setCommentaire(data.commentaire || "");
          setCommentaireVisible(data.commentaire_visible || false);
        }
      });
  }, [business?.id, params.id]);

  useEffect(() => {
    if (!commande) return;
    const peutModifier = commande.statut === "en_attente" && commande.source !== "boutique_en_ligne";
    if (!peutModifier) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [commande, router]);

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandes.detailNotFound")}</p>;

  const dirty =
    (commande.commentaire || "") !== commentaire || (commande.commentaire_visible || false) !== commentaireVisible;

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    setErreur("");
    setSaving(true);
    const commentaireFinal = commentaire.trim();
    const { error } = await supabase
      .from("commandes")
      .update({
        commentaire: commentaireFinal || null,
        commentaire_visible: commentaireFinal ? commentaireVisible : false,
      })
      .eq("id", commande.id);
    setSaving(false);
    if (error) {
      setErreur(t("common.error", { message: error.message }));
      return;
    }
    router.push(retourUrl);
  }

  return (
    <div>
      <FormPageHeader
        title={t(commande.commentaire ? "commandes.modifierCommentaire" : "commandes.ajouterCommentaire")}
        backLabel={t("commandes.detailBackToList")}
        onBack={revenir}
      />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div className="sb-field">
          <label>{t("nouvelle.commentaireLabel")}</label>
          <textarea
            className="sb-input"
            rows={4}
            maxLength={LONGUEUR_MAX}
            placeholder={t("nouvelle.commentairePlaceholder")}
            value={commentaire}
            onChange={(e) => {
              setCommentaire(e.target.value);
              if (!e.target.value.trim()) setCommentaireVisible(false);
            }}
          />
          <p style={{ fontSize: 11, color: "var(--text-faint)", textAlign: "right", margin: "4px 2px 0" }}>
            {commentaire.length}/{LONGUEUR_MAX}
          </p>
        </div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            marginBottom: 16,
            cursor: commentaire.trim() ? "pointer" : "not-allowed",
            opacity: commentaire.trim() ? 1 : 0.5,
          }}
        >
          <input
            type="checkbox"
            checked={commentaireVisible}
            disabled={!commentaire.trim()}
            onChange={(e) => setCommentaireVisible(e.target.checked)}
          />
          {t("nouvelle.commentaireVisibleLabel")}
        </label>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button className="sb-btn sb-btn-primary sb-form-submit" onClick={valider} disabled={saving}>
          <CheckCircle2 size={14} /> {saving ? t("commandes.saving") : t("commandes.saveEdits")}
        </button>
      </div>
    </div>
  );
}
