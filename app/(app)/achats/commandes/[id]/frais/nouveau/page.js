"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";
import PrixAchatConvertible from "@/components/PrixAchatConvertible";

const SOLDES_VIDES = { fonds_roulement: 0, marge_reelle: 0, acomptes_attente: 0, dime_a_verser: 0, marge_disponible: 0 };

// Page complète "Ajouter des frais supplémentaires" sur une commande
// fournisseur (bouton de app/(app)/achats/commandes/[id]/page.js) —
// crée un nouveau frais (commande_fournisseur_frais, voir supabase-
// commande-fournisseur-frais-migration.sql) et, si « Payer maintenant »
// est coché, enregistre dans la foulée son paiement (enregistrer_
// paiement_fournisseur(), type « frais annexes »), qui verrouille ce
// frais précis une fois le paiement réellement effectué — jamais
// avant (voir supabase-paiement-fournisseur-origine-migration.sql).
export default function NouveauFraisCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [reglages, setReglages] = useState(null);
  const [soldes, setSoldes] = useState(SOLDES_VIDES);

  const [libelle, setLibelle] = useState("");
  const [montant, setMontant] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payerMaintenant, setPayerMaintenant] = useState(false);
  const [mode, setMode] = useState("especes");
  const [origine, setOrigine] = useState("fonds_roulement");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    Promise.all([
      supabase.from("commandes_fournisseurs").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
      supabase.from("caisse_reglages").select("date_depart").eq("business_id", business.id).maybeSingle(),
      supabase.from("caisse_soldes").select("*").eq("business_id", business.id).maybeSingle(),
    ]).then(([{ data: cmd }, { data: r }, { data: s }]) => {
      if (!active) return;
      setCommande(cmd || null);
      setReglages(r || null);
      setSoldes(s || SOLDES_VIDES);
    });
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  const dirty = libelle.trim() !== "" || montant !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  async function valider() {
    const m = Number(montant);
    if (!libelle.trim() || !m || m <= 0) return;
    setErreur("");
    setSaving(true);

    const { data: frais, error: erreurFrais } = await supabase
      .from("commande_fournisseur_frais")
      .insert({ commande_fournisseur_id: params.id, libelle: libelle.trim(), montant: m, date_frais: date })
      .select()
      .single();
    if (erreurFrais) {
      setSaving(false);
      setErreur(erreurFrais.message);
      return;
    }

    if (payerMaintenant) {
      const { error: erreurPaiement } = await supabase.rpc("enregistrer_paiement_fournisseur", {
        p_commande_fournisseur_id: params.id,
        p_montant: m,
        p_mode_paiement: mode,
        p_type_paiement: "frais_annexes",
        p_origine: origine,
        p_date: date,
        p_note: libelle.trim(),
        p_cle_idempotence: frais.id,
        p_commande_fournisseur_frais_id: frais.id,
      });
      setSaving(false);
      if (erreurPaiement) {
        setErreur(t("commandesFournisseurs.fraisAjouteSansPaiement", { message: erreurPaiement.message }));
        return;
      }
      router.push(retourUrl);
      return;
    }

    setSaving(false);
    router.push(retourUrl);
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandesFournisseurs.notFound")}</p>;

  const soldeChoisi = origine === "marge_disponible" ? soldes.marge_disponible : soldes.fonds_roulement;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("commandesFournisseurs.ajouterFrais")} subtitle={commande.numero} backLabel={t("commandesFournisseurs.backToCommande")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("commandesFournisseurs.colLibelle")}</label>
          <input className="sb-input" value={libelle} onChange={(e) => setLibelle(e.target.value)} />
        </div>

        <div className="sb-form-grid" style={{ marginBottom: 14 }}>
          <PrixAchatConvertible
            t={t}
            label={t("commandesFournisseurs.montantLabel")}
            placeholder="0"
            value={montant}
            onValueChange={setMontant}
            tauxDefaut={commande.taux_change_valeur}
            deviseDefaut={commande.taux_change_devise}
          />
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("commandesFournisseurs.colDate")}</label>
            <input
              className="sb-input"
              type="date"
              min={payerMaintenant ? reglages?.date_depart || undefined : undefined}
              max={payerMaintenant ? new Date().toISOString().slice(0, 10) : undefined}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: payerMaintenant ? 14 : 16 }}>
          <input id="frais-payer-maintenant" type="checkbox" checked={payerMaintenant} onChange={(e) => setPayerMaintenant(e.target.checked)} />
          <label htmlFor="frais-payer-maintenant" style={{ fontSize: 13 }}>{t("commandesFournisseurs.payerMaintenant")}</label>
        </div>

        {payerMaintenant && (
          <>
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
                <label>{t("commandesFournisseurs.origineLabel")}</label>
                <select className="sb-input" value={origine} onChange={(e) => setOrigine(e.target.value)}>
                  <option value="fonds_roulement">{t("depenses.sourceFonds")}</option>
                  <option value="marge_disponible">{t("depenses.sourceMarge")}</option>
                </select>
              </div>
            </div>
            <p style={{ fontSize: 11, color: "var(--muted)", margin: "-8px 2px 16px" }}>{t("depenses.soldeDisponibleHint", { montant: fmt(soldeChoisi) })}</p>
          </>
        )}

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}

        <button className="sb-btn sb-btn-emerald sb-form-submit" onClick={valider} disabled={saving || !libelle.trim() || !montant || Number(montant) <= 0}>
          <CheckCircle2 size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmerAjoutFrais")}
        </button>
      </div>
    </div>
  );
}
