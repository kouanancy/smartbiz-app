"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

function totalCommande(commande, lignes) {
  return lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + (commande?.frais_annexes_prevus || 0);
}
function payeNet(paiements) {
  return paiements.reduce((s, p) => s + (p.sens === "entree" ? -p.montant : p.montant), 0);
}

// Remplace l'ancienne modale "Enregistrer un paiement" de
// app/(app)/achats/commandes/[id]/page.js — logique, plafond au reste
// dû et proposition de complément sur la marge disponible identiques.
export default function PaiementCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [resteDu, setResteDu] = useState(0);
  const [caisseSoldes, setCaisseSoldes] = useState(null);

  const [montant, setMontant] = useState("");
  const [mode, setMode] = useState("especes");
  const [type, setType] = useState("marchandise");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);
  const [prelevementPropose, setPrelevementPropose] = useState(null);
  const [cle] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [commandeRes, lignesRes, paiementsRes, caisseRes] = await Promise.all([
        supabase.from("commandes_fournisseurs").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("commande_fournisseur_lignes").select("quantite_commandee, cout_unitaire_prevu").eq("commande_fournisseur_id", params.id),
        supabase.from("commande_fournisseur_paiements").select("montant, sens").eq("commande_fournisseur_id", params.id),
        supabase.from("caisse_soldes").select("fonds_roulement, marge_disponible").eq("business_id", business.id).maybeSingle(),
      ]);
      if (!active) return;
      setCommande(commandeRes.data || null);
      setResteDu(Math.max(0, totalCommande(commandeRes.data, lignesRes.data || []) - payeNet(paiementsRes.data || [])));
      setCaisseSoldes(caisseRes.data || { fonds_roulement: 0, marge_disponible: 0 });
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

  async function valider(prelevementMarge) {
    const m = Number(montant);
    if (!m || m <= 0) return;
    if (m > resteDu) {
      setErreur(t("commandesFournisseurs.paiementDepasseResteDu", { montant: fmt(resteDu) }));
      return;
    }
    if (prelevementMarge === undefined) {
      const manque = Math.max(0, m - (caisseSoldes?.fonds_roulement || 0));
      if (manque > 0) {
        setPrelevementPropose({ manque });
        return;
      }
    }
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("enregistrer_paiement_fournisseur", {
      p_commande_fournisseur_id: params.id,
      p_montant: m,
      p_mode_paiement: mode,
      p_type_paiement: type,
      p_prelevement_marge: prelevementMarge || 0,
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
      <FormPageHeader title={t("commandesFournisseurs.enregistrerPaiement")} subtitle={commande.numero} backLabel={t("commandesFournisseurs.backToCommande")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 440 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("commandesFournisseurs.montantLabel")}</label>
          <input
            className="sb-input"
            type="number"
            min={1}
            max={resteDu}
            value={montant}
            onChange={(e) => {
              setMontant(e.target.value);
              setPrelevementPropose(null);
            }}
          />
          <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("commandesFournisseurs.resteDuHint", { montant: fmt(resteDu) })}</p>
        </div>
        <div className="sb-form-grid" style={{ marginBottom: 14 }}>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("commandesFournisseurs.modeLabel")}</label>
            <select className="sb-input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="especes">{t("commandesFournisseurs.mode.especes")}</option>
              <option value="mobile_money">{t("commandesFournisseurs.mode.mobile_money")}</option>
              <option value="virement">{t("commandesFournisseurs.mode.virement")}</option>
            </select>
          </div>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("commandesFournisseurs.typeLabel")}</label>
            <select className="sb-input" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="marchandise">{t("commandesFournisseurs.typePaiement.marchandise")}</option>
              <option value="frais_annexes">{t("commandesFournisseurs.typePaiement.frais_annexes")}</option>
            </select>
          </div>
        </div>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandesFournisseurs.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {prelevementPropose && (
          <div className="sb-card" style={{ background: "var(--amber-bg)", marginBottom: 16, padding: 10 }}>
            <p style={{ fontSize: 12.5, margin: "0 0 8px" }}>
              {t("commandesFournisseurs.fondsInsuffisantMessage", { manque: fmt(prelevementPropose.manque), disponible: fmt(caisseSoldes?.marge_disponible || 0) })}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="sb-btn sb-btn-emerald"
                disabled={prelevementPropose.manque > (caisseSoldes?.marge_disponible || 0)}
                onClick={() => valider(prelevementPropose.manque)}
              >
                {t("commandesFournisseurs.prelever")}
              </button>
              <button className="sb-btn sb-btn-ghost" onClick={() => setPrelevementPropose(null)}>
                {t("commandesFournisseurs.ignorer")}
              </button>
            </div>
          </div>
        )}

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}

        {!prelevementPropose && (
          <button
            className="sb-btn sb-btn-primary"
            style={{ width: "100%", justifyContent: "center" }}
            onClick={() => valider(undefined)}
            disabled={saving || !montant || Number(montant) <= 0 || Number(montant) > resteDu}
          >
            <Banknote size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmer")}
          </button>
        )}
      </div>
    </div>
  );
}
