"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Enregistrer un remboursement" de
// app/(app)/achats/commandes/[id]/page.js — logique identique.
export default function RemboursementCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [montant, setMontant] = useState("");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);
  const [cle] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!business?.id || !params.id) return;
    supabase.from("commandes_fournisseurs").select("numero").eq("id", params.id).eq("business_id", business.id).maybeSingle().then(({ data }) => setCommande(data || null));
  }, [business?.id, params.id]);

  const dirty = montant !== "" || note.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    const m = Number(montant);
    if (!m || m <= 0) return;
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("rembourser_paiement_fournisseur", {
      p_commande_fournisseur_id: params.id,
      p_montant: m,
      p_note: note || null,
      p_cle_idempotence: cle,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push(retourUrl);
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandesFournisseurs.notFound")}</p>;

  return (
    <div>
      <FormPageHeader title={t("commandesFournisseurs.enregistrerRemboursement")} subtitle={commande.numero} backLabel={t("commandesFournisseurs.backToCommande")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("commandesFournisseurs.montantLabel")}</label>
          <input className="sb-input" type="number" min={1} value={montant} onChange={(e) => setMontant(e.target.value)} />
        </div>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandesFournisseurs.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}
        <button
          className="sb-btn sb-btn-primary"
          style={{ width: "100%", justifyContent: "center" }}
          onClick={valider}
          disabled={saving || !montant || Number(montant) <= 0}
        >
          {saving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmer")}
        </button>
      </div>
    </div>
  );
}
