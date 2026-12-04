"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

// Remplace l'ancienne modale "Supprimer définitivement" de app/(app)/
// admin/commercants/[id]/page.js — logique identique (supprimerCommercant()),
// avec la même confirmation par saisie du nom de la boutique, en page
// complète. Cas limite assumé : contrairement aux autres conversions, le
// champ ici ne sert qu'à CONFIRMER une suppression déjà demandée depuis la
// fiche (double confirmation volontaire pour une action irréversible),
// jamais à saisir une donnée métier — voir le rapport pour cette précision.
export default function SupprimerCommercantPage() {
  const { business: moi, session } = useAuth();
  const router = useRouter();
  const params = useParams();
  const t = (key, vars) => tBase(moi?.langue, key, vars);
  const retourUrl = `/admin/commercants/${params.id}`;

  const [commercant, setCommercant] = useState(undefined);
  const [confirmationNom, setConfirmationNom] = useState("");
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!moi?.is_admin || !params.id) return;
    supabase
      .rpc("admin_list_businesses")
      .then(({ data }) => setCommercant((data || []).find((b) => b.id === params.id) || null));
  }, [moi?.is_admin, params.id]);

  useEffect(() => {
    if (commercant && commercant.owner_id === moi.owner_id) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [commercant, moi, router]);

  const dirty = confirmationNom.trim() !== "";

  function revenir() {
    if (dirty && !suppressionEnCours && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    setSuppressionEnCours(true);
    setErreur("");
    try {
      const res = await fetch("/api/admin/supprimer-commercant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ businessId: commercant.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `${res.status}`);
      router.push("/admin");
    } catch (err) {
      setErreur(t("admin.supprimerError", { message: err.message }));
      setSuppressionEnCours(false);
    }
  }

  if (!moi?.is_admin) return null;
  if (commercant === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commercant === null) return null;

  const nomAttendu = commercant.name || t("common.defaultBusinessName");

  return (
    <div>
      <FormPageHeader title={t("admin.supprimerModalTitle")} subtitle={nomAttendu} backLabel={t("admin.detailBackToList")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 420 }}>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 14px" }}>{t("admin.supprimerModalWarning")}</p>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("admin.supprimerModalConfirmLabel", { nom: nomAttendu })}</label>
          <input
            className="sb-input"
            type="text"
            placeholder={t("admin.supprimerModalConfirmPlaceholder")}
            value={confirmationNom}
            onChange={(e) => setConfirmationNom(e.target.value)}
            disabled={suppressionEnCours}
            autoComplete="off"
          />
        </div>

        {erreur && <p style={{ fontSize: 12.5, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}

        <button
          className="sb-btn"
          style={{ width: "100%", justifyContent: "center", background: "var(--coral)", color: "#fff" }}
          onClick={valider}
          disabled={suppressionEnCours || confirmationNom.trim() !== nomAttendu}
        >
          <Trash2 size={14} /> {suppressionEnCours ? t("admin.supprimerEnCours") : t("admin.supprimerDefinitivement")}
        </button>
      </div>
    </div>
  );
}
