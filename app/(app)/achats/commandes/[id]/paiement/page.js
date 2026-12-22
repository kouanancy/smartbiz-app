"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import FormPageHeader from "@/components/FormPageHeader";

function totalCommande(lignes, frais) {
  return lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + frais.reduce((s, f) => s + f.montant, 0);
}
function payeNet(paiements) {
  return paiements.reduce((s, p) => s + (p.sens === "entree" ? -p.montant : p.montant), 0);
}

const AUTRE_ORIGINE = { fonds_roulement: "marge_disponible", marge_disponible: "fonds_roulement" };

// Remplace l'ancienne modale "Enregistrer un paiement" de
// app/(app)/achats/commandes/[id]/page.js — logique et plafond au
// reste dû identiques, choix explicite de l'origine (par défaut Fonds
// de roulement) désormais possible, avec un message qui nomme
// exactement ce qui manque dans chaque sens et, si les deux lignes ne
// suffisent jamais, un lien vers l'apport de fonds (voir supabase-
// paiement-fournisseur-origine-migration.sql, point 2).
export default function PaiementCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const retourUrl = `/achats/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [resteDu, setResteDu] = useState(0);
  const [reglages, setReglages] = useState(null);
  const [caisseSoldes, setCaisseSoldes] = useState(null);

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [montant, setMontant] = useState("");
  const [mode, setMode] = useState("especes");
  const [type, setType] = useState("marchandise");
  const [origine, setOrigine] = useState("fonds_roulement");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);
  const [completerPropose, setCompleterPropose] = useState(null);
  const [cle] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [commandeRes, lignesRes, fraisRes, paiementsRes, reglagesRes, caisseRes] = await Promise.all([
        supabase.from("commandes_fournisseurs").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("commande_fournisseur_lignes").select("quantite_commandee, cout_unitaire_prevu").eq("commande_fournisseur_id", params.id),
        supabase.from("commande_fournisseur_frais").select("montant").eq("commande_fournisseur_id", params.id),
        supabase.from("commande_fournisseur_paiements").select("montant, sens").eq("commande_fournisseur_id", params.id),
        supabase.from("caisse_reglages").select("date_depart").eq("business_id", business.id).maybeSingle(),
        supabase.from("caisse_soldes").select("fonds_roulement, marge_disponible").eq("business_id", business.id).maybeSingle(),
      ]);
      if (!active) return;
      setCommande(commandeRes.data || null);
      const reste = Math.max(0, totalCommande(lignesRes.data || [], fraisRes.data || []) - payeNet(paiementsRes.data || []));
      setResteDu(reste);
      setReglages(reglagesRes.data || null);
      setCaisseSoldes(caisseRes.data || { fonds_roulement: 0, marge_disponible: 0 });
      setMontant((m) => (m === "" ? String(reste || "") : m));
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

  function soldeDe(o) {
    return o === "marge_disponible" ? caisseSoldes?.marge_disponible || 0 : caisseSoldes?.fonds_roulement || 0;
  }

  async function enregistrer(m) {
    setErreur("");
    setSaving(true);
    const { error } = await supabase.rpc("enregistrer_paiement_fournisseur", {
      p_commande_fournisseur_id: params.id,
      p_montant: m,
      p_mode_paiement: mode,
      p_type_paiement: type,
      p_origine: origine,
      p_date: date,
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

  async function valider(confirme) {
    const m = Number(montant);
    if (!m || m <= 0) return;
    if (m > resteDu) {
      setErreur(t("commandesFournisseurs.paiementDepasseResteDu", { montant: fmt(resteDu) }));
      return;
    }

    if (!confirme) {
      const soldePrincipal = soldeDe(origine);
      if (m > soldePrincipal) {
        const soldeSecondaire = soldeDe(AUTRE_ORIGINE[origine]);
        const manqueTotal = m - soldePrincipal - soldeSecondaire;
        setCompleterPropose({ manque: m - soldePrincipal, suffisant: manqueTotal <= 0, manqueTotal });
        return;
      }
    }
    setCompleterPropose(null);
    await enregistrer(m);
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandesFournisseurs.notFound")}</p>;

  return (
    <div className="sb-page-form">
      <FormPageHeader title={t("commandesFournisseurs.effectuerPaiement")} subtitle={commande.numero} backLabel={t("commandesFournisseurs.backToCommande")} onBack={revenir} />

      <div className="sb-card" style={{ maxWidth: 460 }}>
        <div className="sb-form-grid" style={{ marginBottom: 14 }}>
          <div className="sb-field" style={{ margin: 0 }}>
            <label>{t("commandesFournisseurs.dateLabel")}</label>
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
            <label>{t("commandesFournisseurs.montantLabel")}</label>
            <input
              className="sb-input"
              type="number"
              min={1}
              max={resteDu}
              value={montant}
              onChange={(e) => {
                setMontant(e.target.value);
                setCompleterPropose(null);
              }}
            />
          </div>
        </div>
        <p style={{ fontSize: 11, color: "var(--muted)", margin: "-8px 2px 14px" }}>{t("commandesFournisseurs.resteDuHint", { montant: fmt(resteDu) })}</p>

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

        <div className="sb-field" style={{ marginBottom: 14 }}>
          <label>{t("commandesFournisseurs.origineLabel")}</label>
          <div className="sb-toggle-group">
            <button className={`sb-toggle-item${origine === "fonds_roulement" ? " active" : ""}`} onClick={() => { setOrigine("fonds_roulement"); setCompleterPropose(null); }}>
              {t("depenses.sourceFonds")}
            </button>
            <button className={`sb-toggle-item${origine === "marge_disponible" ? " active" : ""}`} onClick={() => { setOrigine("marge_disponible"); setCompleterPropose(null); }}>
              {t("depenses.sourceMarge")}
            </button>
          </div>
          <p style={{ fontSize: 11, color: "var(--muted)", margin: "5px 2px 0" }}>{t("depenses.soldeDisponibleHint", { montant: fmt(soldeDe(origine)) })}</p>
        </div>

        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandesFournisseurs.noteLabel")}</label>
          <input className="sb-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {completerPropose && (
          <div className="sb-card" style={{ background: "var(--amber-bg)", marginBottom: 16, padding: 10 }}>
            {completerPropose.suffisant ? (
              <>
                <p style={{ fontSize: 12.5, margin: "0 0 8px" }}>
                  {t(origine === "fonds_roulement" ? "commandesFournisseurs.fondsInsuffisantMessage" : "commandesFournisseurs.margeInsuffisanteMessage", {
                    manque: fmt(completerPropose.manque),
                    disponible: fmt(soldeDe(AUTRE_ORIGINE[origine])),
                  })}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="sb-btn sb-btn-emerald" onClick={() => valider(true)}>
                    {t("commandesFournisseurs.completer")}
                  </button>
                  <button className="sb-btn sb-btn-ghost" onClick={() => setCompleterPropose(null)}>
                    {t("commandesFournisseurs.ignorer")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p style={{ fontSize: 12.5, margin: "0 0 8px" }}>
                  {t("commandesFournisseurs.deuxLignesInsuffisantesMessage", { manque: fmt(completerPropose.manqueTotal) })}
                </p>
                <button className="sb-btn sb-btn-ghost" onClick={() => router.push("/tresorerie/caisse/geste/apport")}>
                  {t("caisse.apportFonds")}
                </button>
              </>
            )}
          </div>
        )}

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 14px" }}>{erreur}</p>}

        {!completerPropose && (
          <button
            className="sb-btn sb-btn-primary sb-form-submit"
            onClick={() => valider(false)}
            disabled={saving || !montant || Number(montant) <= 0 || Number(montant) > resteDu}
          >
            <Banknote size={14} /> {saving ? t("commandesFournisseurs.enregistrement") : t("commandesFournisseurs.confirmer")}
          </button>
        )}
      </div>
    </div>
  );
}
