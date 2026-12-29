"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";

const STATUT_BADGE_RECEPTION = {
  brouillon: "sb-badge-amber",
  validee: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

// Page dédiée (pas de modale) qui remplace les deux blocs "Historique des
// paiements" et "Réceptions liées" retirés du bas de
// app/(app)/achats/commandes/[id]/page.js — un seul flux chronologique,
// filtrable, pour alléger la fiche détail. Lecture seule : aucune
// logique métier ici, seul le tri/filtre d'un même ensemble de données
// déjà chargées ailleurs.
export default function HistoriqueCommandeFournisseurPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [commande, setCommande] = useState(undefined);
  const [paiements, setPaiements] = useState([]);
  const [receptions, setReceptions] = useState([]);
  const [filtre, setFiltre] = useState("tout");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [cmdRes, paiementsRes, receptionsRes] = await Promise.all([
        supabase.from("commandes_fournisseurs").select("id, numero").eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("commande_fournisseur_paiements").select("*").eq("commande_fournisseur_id", params.id),
        supabase.from("receptions").select("id, numero, date_reception, statut, reception_lignes(id)").eq("commande_fournisseur_id", params.id),
      ]);
      if (!active) return;
      setCommande(cmdRes.data || null);
      setPaiements(paiementsRes.data || []);
      setReceptions(receptionsRes.data || []);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/achats/commandes")}>
          <ArrowLeft size={15} /> {t("commandesFournisseurs.backToList")}
        </button>
        <p className="sb-sub">{t("commandesFournisseurs.notFound")}</p>
      </div>
    );
  }

  const parDateDesc = (a, b) => new Date(b.date) - new Date(a.date);
  const lignesPaiements = paiements.map((p) => ({ type: "paiement", date: p.date_paiement, data: p })).sort(parDateDesc);
  const lignesReceptions = receptions.map((r) => ({ type: "reception", date: r.date_reception, data: r })).sort(parDateDesc);
  const toutes = [...lignesPaiements, ...lignesReceptions].sort(parDateDesc);
  const lignesAffichees = filtre === "paiements" ? lignesPaiements : filtre === "receptions" ? lignesReceptions : toutes;

  return (
    <div className="sb-page-detail">
      <button className="sb-back-link" onClick={() => router.push(`/achats/commandes/${commande.id}`)}>
        <ArrowLeft size={15} /> {commande.numero}
      </button>

      <h1 className="sb-h1">{t("commandesFournisseurs.historiqueTitle")}</h1>
      <p className="sb-sub">{t("commandesFournisseurs.historiqueSubtitle")}</p>

      <div className="sb-toggle-group" style={{ margin: "14px 0" }}>
        <button className={`sb-toggle-item${filtre === "tout" ? " active" : ""}`} onClick={() => setFiltre("tout")}>
          {t("commandesFournisseurs.historiqueFiltreTout")}
        </button>
        <button className={`sb-toggle-item${filtre === "paiements" ? " active" : ""}`} onClick={() => setFiltre("paiements")}>
          {t("commandesFournisseurs.historiqueFiltrePaiements")}
        </button>
        <button className={`sb-toggle-item${filtre === "receptions" ? " active" : ""}`} onClick={() => setFiltre("receptions")}>
          {t("commandesFournisseurs.historiqueFiltreReceptions")}
        </button>
      </div>

      <div className="sb-card">
        {lignesAffichees.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandesFournisseurs.historiqueAucunMouvement")}</p>
        ) : (
          lignesAffichees.map((ligne) =>
            ligne.type === "paiement" ? (
              <div key={`p-${ligne.data.id}`} className="sb-order-row" style={{ cursor: "default" }}>
                <div className="sb-order-row-left">
                  <div className="sb-order-row-text">
                    <span className="sb-order-row-numero">
                      {t("commandesFournisseurs.historiquePaiementTitre", {
                        sens: t(ligne.data.sens === "entree" ? "commandesFournisseurs.sensRemboursement" : "commandesFournisseurs.sensPaiement"),
                        type: t(`commandesFournisseurs.typePaiement.${ligne.data.type_paiement}`),
                      })}
                    </span>
                    <span className="sb-order-row-meta">
                      {new Date(ligne.data.date_paiement).toLocaleDateString(dateLocale(business?.langue))}
                      {" · "}
                      {t(`commandesFournisseurs.mode.${ligne.data.mode_paiement}`)}
                      {ligne.data.note ? ` · ${ligne.data.note}` : ""}
                    </span>
                  </div>
                </div>
                <div className="sb-order-row-right">
                  <span className="sb-order-row-montant" style={{ color: ligne.data.sens === "entree" ? "var(--emerald)" : undefined }}>
                    {fmt(ligne.data.montant)}
                  </span>
                  <span className="sb-order-row-badges">
                    <span className={`sb-badge ${ligne.data.sens === "entree" ? "sb-badge-emerald" : "sb-badge-muted"}`} style={{ fontSize: 10.5 }}>
                      {t(ligne.data.sens === "entree" ? "commandesFournisseurs.sensRemboursement" : "commandesFournisseurs.sensPaiement")}
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div key={`r-${ligne.data.id}`} className="sb-order-row" onClick={() => router.push(`/achats/${ligne.data.id}`)}>
                <div className="sb-order-row-left">
                  <div className="sb-order-row-text">
                    <span className="sb-order-row-numero">{t("commandesFournisseurs.historiqueReceptionTitre", { numero: ligne.data.numero })}</span>
                    <span className="sb-order-row-meta">
                      {new Date(ligne.data.date_reception).toLocaleDateString(dateLocale(business?.langue))}
                      {" · "}
                      {t("commandesFournisseurs.historiqueReceptionMeta", { n: (ligne.data.reception_lignes || []).length })}
                    </span>
                  </div>
                </div>
                <div className="sb-order-row-right">
                  <span className="sb-order-row-badges">
                    <span className={`sb-badge ${STATUT_BADGE_RECEPTION[ligne.data.statut] || "sb-badge-amber"}`} style={{ fontSize: 10.5 }}>
                      {t(`achats.statut.${ligne.data.statut}`)}
                    </span>
                  </span>
                </div>
              </div>
            )
          )
        )}
      </div>
    </div>
  );
}
