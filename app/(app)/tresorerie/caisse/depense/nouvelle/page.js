"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Receipt } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

const SOLDES_VIDES = { fonds_roulement: 0, marge_reelle: 0, acomptes_attente: 0, dime_a_verser: 0, marge_disponible: 0 };
const CATEGORIES = ["campagne_marketing", "cadeaux_hors_stock", "abonnements_souscriptions", "emballage", "transport", "autre"];

// Page complète "Enregistrer une dépense" (bouton de components/
// CaisseSection.js) — une sortie de caisse qui n'est pas un achat de
// stock. "Prélever sur" par défaut sur la marge disponible (hors dîme
// à verser), contrairement au paiement fournisseur (par défaut sur le
// fonds de roulement, voir app/(app)/achats/commandes/[id]/paiement/
// page.js) : une dépense de fonctionnement grève naturellement le
// profit plutôt que la trésorerie réservée au réassort.
export default function NouvelleDepensePage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [reglages, setReglages] = useState(null);
  const [soldes, setSoldes] = useState(SOLDES_VIDES);

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [montant, setMontant] = useState("");
  const [categorie, setCategorie] = useState("campagne_marketing");
  const [libelle, setLibelle] = useState("");
  const [note, setNote] = useState("");
  const [source, setSource] = useState("marge_reelle");
  const [cle] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/tresorerie");
  }, [business, router]);

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    Promise.all([
      supabase.from("caisse_reglages").select("*").eq("business_id", business.id).maybeSingle(),
      supabase.from("caisse_soldes").select("*").eq("business_id", business.id).maybeSingle(),
    ]).then(([{ data: r }, { data: s }]) => {
      if (!active) return;
      setReglages(r || null);
      setSoldes(s || SOLDES_VIDES);
    });
    return () => {
      active = false;
    };
  }, [business?.id]);

  const dirty = montant !== "" || libelle.trim() !== "" || note.trim() !== "";

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push("/tresorerie");
  }

  async function valider() {
    const m = Number(montant);
    if (!m || m <= 0 || !libelle.trim()) return;
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("enregistrer_depense", {
      p_business_id: business.id,
      p_montant: m,
      p_categorie: categorie,
      p_libelle: libelle.trim(),
      p_source: source,
      p_note: note || null,
      p_date: date,
      p_cle_idempotence: cle,
    });
    setSaving(false);
    if (error) {
      setErreur(error.message);
      return;
    }
    router.push("/tresorerie");
  }

  const soldeChoisi = source === "marge_reelle" ? soldes.marge_disponible : soldes.fonds_roulement;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("depenses.nouvelle")} backLabel={t("common.retour")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div className="sb-form-grid" style={{ marginBottom: 14 }}>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("depenses.dateLabel")}</label>
            <input
              className="sb-input"
              type="date"
              min={reglages?.date_depart || undefined}
              max={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("depenses.montantLabel")}</label>
            <input className="sb-input" type="number" min={1} value={montant} onChange={(e) => setMontant(e.target.value)} />
          </div>
        </div>

        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("depenses.categorieLabel")}</label>
          <select className="sb-input" value={categorie} onChange={(e) => setCategorie(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{t(`depenses.categorie.${c}`)}</option>
            ))}
          </select>
        </div>

        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("depenses.libelleLabel")}</label>
          <input className="sb-input" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder={t("depenses.libellePlaceholder")} />
        </div>

        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("depenses.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("depenses.sourceLabel")}</label>
          <div className="sb-toggle-group">
            <button className={`sb-toggle-item${source === "marge_reelle" ? " active" : ""}`} onClick={() => setSource("marge_reelle")}>
              {t("depenses.sourceMarge")}
            </button>
            <button className={`sb-toggle-item${source === "fonds_roulement" ? " active" : ""}`} onClick={() => setSource("fonds_roulement")}>
              {t("depenses.sourceFonds")}
            </button>
          </div>
          <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("depenses.soldeDisponibleHint", { montant: fmt(soldeChoisi) })}</p>
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}

        <button
          className="sb-btn sb-btn-primary sb-form-submit"
          onClick={valider}
          disabled={saving || !montant || Number(montant) <= 0 || !libelle.trim()}
        >
          <Receipt size={14} /> {saving ? t("depenses.enregistrement") : t("depenses.confirmer")}
        </button>
      </div>
    </div>
  );
}
