"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { calculerRemiseMontant, remiseValide } from "@/lib/commandeRemise";
import FormPageHeader from "@/components/FormPageHeader";
import ResumeCommandeTotaux from "@/components/ResumeCommandeTotaux";

// Remplace/complète le récapitulatif de Nouvelle commande pour une
// commande déjà enregistrée — même calcul (lib/commandeRemise.js), même
// message de refus, même colonnes (commandes.remise_type/remise_valeur/
// remise_montant, voir supabase-commande-remise-migration.sql). Accessible
// uniquement tant que la commande est en attente, jamais pour une
// commande boutique en ligne (voir le garde-fou ci-dessous, qui reflète
// commande.statut !== "en_attente" || estBoutiqueEnLigne masqué dans
// app/(app)/commandes/[id]/page.js) : au-delà, la contrainte
// commandes_remise_montant_check protège la marge mais ne verrouille pas
// à elle seule l'édition après livraison — ce garde côté écran, identique
// à celui de .../modifier/page.js, en tient lieu ici.
export default function RemiseCommandePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [remiseType, setRemiseType] = useState("pourcentage");
  const [remiseValeur, setRemiseValeur] = useState("");
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("commandes")
      .select("id, numero, ca, marge, livraison_frais, statut, source, remise_type, remise_valeur, remise_montant")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => {
        setCommande(data || null);
        if (data) {
          setRemiseType(data.remise_type || "pourcentage");
          setRemiseValeur(data.remise_valeur != null ? String(data.remise_valeur) : "");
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

  const totalCommande = commande.ca + (commande.livraison_frais || 0);
  const remiseMontant = calculerRemiseMontant({ type: remiseType, valeur: remiseValeur, totalCommande });
  const remiseTropElevee = remiseMontant > 0 && !remiseValide({ remiseMontant, marge: commande.marge });
  const dirty = (commande.remise_type || "pourcentage") !== remiseType || (commande.remise_valeur != null ? String(commande.remise_valeur) : "") !== remiseValeur;

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    if (remiseTropElevee) {
      setErreur(t("commandes.remiseTropElevee"));
      return;
    }
    setErreur("");
    setSaving(true);
    const { error } = await supabase
      .from("commandes")
      .update({
        remise_type: remiseMontant > 0 ? remiseType : null,
        remise_valeur: remiseMontant > 0 ? Number(remiseValeur) : null,
        remise_montant: remiseMontant,
      })
      .eq("id", commande.id);
    setSaving(false);
    if (error) {
      // Filet de sécurité : la contrainte commandes_remise_montant_check
      // peut refuser même après le contrôle ci-dessus (ex. marge modifiée
      // entre le chargement de cette page et l'enregistrement) — même
      // message, jamais l'erreur Postgres brute.
      setErreur(t("commandes.remiseTropElevee"));
      return;
    }
    router.push(retourUrl);
  }

  return (
    <div>
      <FormPageHeader
        title={t(commande.remise_montant > 0 ? "commandes.modifierRemise" : "commandes.ajouterRemise")}
        backLabel={t("commandes.detailBackToList")}
        onBack={revenir}
      />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <div className="sb-field" style={{ flex: "0 0 92px" }}>
            <label>{t("commandes.remiseLabel")}</label>
            <select className="sb-input" value={remiseType} onChange={(e) => setRemiseType(e.target.value)}>
              <option value="pourcentage">%</option>
              <option value="montant">{business?.devise || "FCFA"}</option>
            </select>
          </div>
          <div className="sb-field" style={{ flex: 1 }}>
            <label>&nbsp;</label>
            <input
              className="sb-input"
              type="number"
              min={0}
              placeholder="0"
              value={remiseValeur}
              onChange={(e) => setRemiseValeur(e.target.value)}
            />
          </div>
        </div>
        {remiseTropElevee && <p style={{ fontSize: 11, color: "var(--coral)", margin: "-4px 2px 12px" }}>{t("commandes.remiseTropElevee")}</p>}

        <div style={{ marginBottom: 16 }}>
          <ResumeCommandeTotaux
            t={t}
            fmt={fmt}
            totalArticles={commande.ca}
            fraisLivraison={commande.livraison_frais || 0}
            margeReelle={commande.marge}
            toujoursAfficherFraisLivraison
            remiseMontant={remiseMontant}
            remiseType={remiseMontant > 0 ? remiseType : null}
            remiseValeur={remiseValeur}
          />
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button
          className="sb-btn sb-btn-primary sb-form-submit"
          onClick={valider}
          disabled={saving || remiseTropElevee}
        >
          <CheckCircle2 size={14} /> {saving ? t("commandes.saving") : t("commandes.saveEdits")}
        </button>
      </div>
    </div>
  );
}
