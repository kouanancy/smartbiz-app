"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";

// À la différence d'une réception (créée immédiatement, voir
// app/(app)/achats/nouvelle/page.js), une commande fournisseur exige un
// fournisseur dès sa création (fournisseur_id not null) -- ce court
// formulaire le demande avant d'insérer le brouillon, plutôt que de
// créer puis forcer sa saisie juste après sur l'écran de détail.
export default function NouvelleCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [fournisseurs, setFournisseurs] = useState([]);
  const [fournisseurId, setFournisseurId] = useState("");
  const [erreur, setErreur] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!business?.id) return;
    supabase
      .from("fournisseurs")
      .select("id, nom")
      .eq("business_id", business.id)
      .eq("actif", true)
      .order("nom")
      .then(({ data }) => setFournisseurs(data || []));
  }, [business?.id]);

  async function creer() {
    if (!fournisseurId) return;
    setSaving(true);
    setErreur("");
    const { data: commande, error } = await supabase
      .from("commandes_fournisseurs")
      .insert({
        business_id: business.id,
        fournisseur_id: fournisseurId,
        taux_change_valeur: business.taux_change_valeur,
        taux_change_devise: business.taux_change_devise,
      })
      .select()
      .single();
    if (error || !commande) {
      setErreur(error?.message || t("commandesFournisseurs.creationError"));
      setSaving(false);
      return;
    }
    router.replace(`/achats/commandes/${commande.id}`);
  }

  return (
    <div>
      <button className="sb-back-link" onClick={() => router.push("/achats/commandes")}>
        <ArrowLeft size={15} /> {t("commandesFournisseurs.backToList")}
      </button>

      <h1 className="sb-h1">{t("commandesFournisseurs.nouvelle")}</h1>

      <div className="sb-card" style={{ marginTop: 14, maxWidth: 420 }}>
        {fournisseurs.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandesFournisseurs.aucunFournisseurDisponible")}</p>
        ) : (
          <div className="sb-field" style={{ marginBottom: 14 }}>
            <label>{t("commandesFournisseurs.fournisseurLabel")}</label>
            <select className="sb-input" value={fournisseurId} onChange={(e) => setFournisseurId(e.target.value)}>
              <option value="">{t("commandesFournisseurs.choisirFournisseur")}</option>
              {fournisseurs.map((f) => (
                <option key={f.id} value={f.id}>{f.nom}</option>
              ))}
            </select>
          </div>
        )}
        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}
        <button className="sb-btn sb-btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={creer} disabled={!fournisseurId || saving}>
          <CheckCircle2 size={14} /> {saving ? t("commandesFournisseurs.creationEnCours") : t("commandesFournisseurs.creer")}
        </button>
      </div>
    </div>
  );
}
