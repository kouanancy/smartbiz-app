"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { MODES_PAIEMENT_ACOMPTE } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Ajouter un acompte" de app/(app)/commandes/
// [id]/page.js — logique identique (validerAcompte()), en page complète.
function totalAcompteVerse(commande) {
  return (commande.commande_acomptes || []).filter((a) => a.statut === "verse").reduce((s, a) => s + a.montant, 0);
}

function resteAPayerArticles(commande) {
  if (commande.paye_totalite) return 0;
  return Math.max(0, commande.ca - totalAcompteVerse(commande));
}

export default function AjouterAcomptePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [montant, setMontant] = useState("");
  const [mode, setMode] = useState(MODES_PAIEMENT_ACOMPTE[0]);
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase
      .from("commandes")
      .select("id, ca, paye_totalite, solde, statut, source, commande_acomptes(montant, statut)")
      .eq("id", params.id)
      .eq("business_id", business.id)
      .maybeSingle()
      .then(({ data }) => setCommande(data || null));
  }, [business?.id, params.id]);

  useEffect(() => {
    if (!commande) return;
    const peutAjouter = commande.statut === "en_attente" && !commande.paye_totalite && !commande.solde && commande.source !== "boutique_en_ligne";
    if (!peutAjouter) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [commande, router]);

  const dirty = montant !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    const m = Number(montant);
    if (!m || m <= 0) return;
    const reste = resteAPayerArticles(commande);
    if (m > reste) {
      setErreur(t("commandes.acompteMontantDepasseArticles", { montant: fmt(reste) }));
      return;
    }
    setErreur("");
    setSaving(true);
    const { error } = await supabase.from("commande_acomptes").insert({
      commande_id: commande.id,
      business_id: business.id,
      montant: m,
      mode_paiement: mode,
    });
    setSaving(false);
    if (error) {
      setErreur(t("commandes.acompteError", { message: error.message }));
      return;
    }
    router.push(retourUrl);
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandes.detailNotFound")}</p>;

  const reste = resteAPayerArticles(commande);

  return (
    <div>
      <FormPageHeader title={t("commandes.ajouterAcompte")} backLabel={t("commandes.detailBackToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("commandes.acompteMontantLabel")}</label>
          <input className="sb-input" type="number" min={1} max={reste} value={montant} onChange={(e) => setMontant(e.target.value)} />
          <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("commandes.acompteMontantHint", { montant: fmt(reste) })}</p>
        </div>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandes.acompteModePaiementLabel")}</label>
          <select className="sb-input" value={mode} onChange={(e) => setMode(e.target.value)}>
            {MODES_PAIEMENT_ACOMPTE.map((m) => (
              <option key={m} value={m}>{m === "especes" ? t("commandes.especes") : t("commandes.mobileMoney")}</option>
            ))}
          </select>
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button
          className="sb-btn sb-btn-primary"
          style={{ width: "100%", justifyContent: "center" }}
          onClick={valider}
          disabled={saving || !montant || Number(montant) <= 0 || Number(montant) > reste}
        >
          <Banknote size={14} /> {saving ? t("commandes.saving") : t("commandes.enregistrerAcompte")}
        </button>
      </div>
    </div>
  );
}
