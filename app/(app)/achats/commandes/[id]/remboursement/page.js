"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

function payeNet(paiements) {
  return paiements.reduce((s, p) => s + (p.sens === "entree" ? -p.montant : p.montant), 0);
}

// Remplace l'ancienne modale "Enregistrer un remboursement" de
// app/(app)/achats/commandes/[id]/page.js. Le choix du paiement concerné
// pré-remplit et plafonne le montant par commodité, mais
// rembourser_paiement_fournisseur() (supabase-commandes-fournisseurs-
// migration.sql) ne lie pas un remboursement à une ligne de paiement
// précise -- seul le plafond global (payé non remboursé) est appliqué
// par la fonction elle-même, comme avant.
export default function RemboursementCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [paiements, setPaiements] = useState([]);
  const [resteRemboursable, setResteRemboursable] = useState(0);
  const [paiementChoisiId, setPaiementChoisiId] = useState("");
  const [montant, setMontant] = useState("");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);
  const [cle] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [commandeRes, paiementsRes] = await Promise.all([
        supabase.from("commandes_fournisseurs").select("numero").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("commande_fournisseur_paiements").select("*").eq("commande_fournisseur_id", params.id).order("date_paiement", { ascending: false }).order("created_at", { ascending: false }),
      ]);
      if (!active) return;
      setCommande(commandeRes.data || null);
      const tousPaiements = paiementsRes.data || [];
      setPaiements(tousPaiements.filter((p) => p.sens === "sortie"));
      setResteRemboursable(Math.max(0, payeNet(tousPaiements)));
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  const dirty = montant !== "" || note.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  function choisirPaiement(id) {
    setPaiementChoisiId(id);
    const p = paiements.find((x) => x.id === id);
    if (p) setMontant(String(Math.min(p.montant, resteRemboursable) || ""));
  }

  async function valider() {
    const m = Number(montant);
    if (!m || m <= 0) return;
    if (m > resteRemboursable) {
      setErreur(t("commandesFournisseurs.remboursementDepassePayeMessage", { montant: fmt(resteRemboursable) }));
      return;
    }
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
    <div className="sb-page-form">
      <FormPageHeader title={t("commandesFournisseurs.effectuerRemboursement")} subtitle={commande.numero} backLabel={t("commandesFournisseurs.backToCommande")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 460 }}>
        {paiements.length > 0 && (
          <div className="sb-field" style={{ marginBottom: 14 }}>
            <label>{t("commandesFournisseurs.paiementConcerneLabel")}</label>
            <select className="sb-input" value={paiementChoisiId} onChange={(e) => choisirPaiement(e.target.value)}>
              <option value="">{t("commandesFournisseurs.paiementConcerneVide")}</option>
              {paiements.map((p) => (
                <option key={p.id} value={p.id}>
                  {new Date(p.date_paiement).toLocaleDateString(dateLocale(business?.langue))} · {t(`commandesFournisseurs.mode.${p.mode_paiement}`)} · {fmt(p.montant)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="sb-field" style={{ marginBottom: 6 }}>
          <label>{t("commandesFournisseurs.montantLabel")}</label>
          <input
            className="sb-input"
            type="number"
            min={1}
            max={resteRemboursable}
            value={montant}
            onChange={(e) => {
              setMontant(e.target.value);
              setPaiementChoisiId("");
            }}
          />
        </div>
        <p style={{ fontSize: 11, color: "var(--muted)", margin: "0 2px 14px" }}>{t("commandesFournisseurs.resteRemboursableHint", { montant: fmt(resteRemboursable) })}</p>

        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandesFournisseurs.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}
        <button
          className="sb-btn sb-btn-primary sb-form-submit"
          onClick={valider}
          disabled={saving || !montant || Number(montant) <= 0 || Number(montant) > resteRemboursable}
        >
          {saving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmer")}
        </button>
      </div>
    </div>
  );
}
