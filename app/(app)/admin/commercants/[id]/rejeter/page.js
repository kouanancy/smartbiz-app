"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Rejeter" de app/(app)/admin/commercants/
// [id]/page.js — logique identique (confirmerRejet()), en page complète.
export default function RejeterPaiementPage() {
  const { business: moi, refreshBusiness } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(moi?.langue, key, vars);
  const retourUrl = `/admin/commercants/${params.id}`;

  const [commercant, setCommercant] = useState(undefined);
  const [paiementEnAttente, setPaiementEnAttente] = useState(undefined);
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!moi?.is_admin || !params.id) return;
    let active = true;
    async function load() {
      const [{ data: liste }, { data: paiements }] = await Promise.all([
        supabase.rpc("admin_list_businesses"),
        supabase
          .from("paiements_abonnement")
          .select("*")
          .eq("business_id", params.id)
          .eq("statut", "en_attente")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      if (!active) return;
      setCommercant((liste || []).find((b) => b.id === params.id) || null);
      setPaiementEnAttente(paiements?.[0] || null);
    }
    load();
    return () => {
      active = false;
    };
  }, [moi?.is_admin, params.id]);

  useEffect(() => {
    if (paiementEnAttente === null) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [paiementEnAttente, router]);

  const dirty = raison.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    if (!raison.trim()) return;
    const { error } = await supabase
      .rpc("admin_reject_payment", { p_paiement_id: paiementEnAttente.id, p_raison: raison.trim() })
      .single();
    if (error) {
      setErreur(t("admin.rejectError", { message: error.message }));
      return;
    }
    if (commercant.owner_id === moi.owner_id) refreshBusiness();
    router.push(retourUrl);
  }

  if (!moi?.is_admin) return null;
  if (commercant === undefined || paiementEnAttente === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commercant === null || !paiementEnAttente) return null;

  return (
    <div>
      <FormPageHeader title={t("admin.rejeterModalTitle")} subtitle={commercant.name} backLabel={t("admin.detailBackToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 14px" }}>{t("admin.rejeterModalSub")}</p>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("admin.raisonRejetLabel")}</label>
          <textarea
            className="sb-input"
            rows={4}
            style={{ resize: "vertical", fontFamily: "inherit" }}
            placeholder={t("admin.raisonRejetPlaceholder")}
            value={raison}
            onChange={(e) => setRaison(e.target.value)}
          />
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button
          className="sb-btn"
          style={{ width: "100%", justifyContent: "center", background: "var(--coral)", color: "#fff" }}
          onClick={valider}
          disabled={!raison.trim()}
        >
          {t("admin.confirmerRejet")}
        </button>
      </div>
    </div>
  );
}
