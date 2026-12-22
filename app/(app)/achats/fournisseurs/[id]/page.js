"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, RotateCcw, UserX } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";

const STATUT_BADGE_CLASS = {
  brouillon: "sb-badge-amber",
  commandee: "sb-badge-amber",
  partiellement_recue: "sb-badge-amber",
  recue: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

// Fiche fournisseur : champs modifiables, désactivation plutôt que
// suppression, et historique de ses commandes + paiements (toutes
// boutiques confondues non -- toujours la sienne, via RLS).
export default function FournisseurDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [fournisseur, setFournisseur] = useState(undefined);
  const [commandes, setCommandes] = useState([]);
  const [paiements, setPaiements] = useState([]);

  async function charger() {
    const { data } = await supabase.from("fournisseurs").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle();
    setFournisseur(data || null);
    if (!data) return;
    const [commandesRes, paiementsRes] = await Promise.all([
      supabase.from("commandes_fournisseurs").select("*").eq("fournisseur_id", data.id).order("created_at", { ascending: false }),
      supabase
        .from("commande_fournisseur_paiements")
        .select("*, commandes_fournisseurs!inner(numero, fournisseur_id)")
        .eq("commandes_fournisseurs.fournisseur_id", data.id)
        .order("created_at", { ascending: false }),
    ]);
    setCommandes(commandesRes.data || []);
    setPaiements(paiementsRes.data || []);
  }

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial depuis Supabase (fournisseur + historique), même principe que les autres pages de détail
    charger().then(() => {
      if (!active) return;
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- charger() ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente
  }, [business?.id, params.id]);

  async function desactiver() {
    const { error } = await supabase.from("fournisseurs").update({ actif: false }).eq("id", fournisseur.id);
    if (error) window.alert(t("fournisseurs.desactiverError", { message: error.message }));
    else charger();
  }

  async function reactiver() {
    const { error } = await supabase.from("fournisseurs").update({ actif: true }).eq("id", fournisseur.id);
    if (error) window.alert(t("fournisseurs.reactiverError", { message: error.message }));
    else charger();
  }

  if (fournisseur === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (fournisseur === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/achats/fournisseurs")}>
          <ArrowLeft size={15} /> {t("fournisseurs.backToList")}
        </button>
        <p className="sb-sub">{t("fournisseurs.notFound")}</p>
      </div>
    );
  }

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/achats/fournisseurs")}>
        <ArrowLeft size={15} /> {t("fournisseurs.backToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{fournisseur.nom}</h1>
          <p className="sb-sub">{fournisseur.pays || "—"}</p>
        </div>
        {fournisseur.actif === false ? (
          <span className="sb-badge sb-badge-amber" style={{ fontSize: 13, padding: "6px 12px" }}>{t("common.badgeDesactive")}</span>
        ) : (
          <span className="sb-badge sb-badge-emerald" style={{ fontSize: 13, padding: "6px 12px" }}>{t("common.badgeActif")}</span>
        )}
      </div>

      <div className="sb-split">
      <div className="sb-card sb-split-col-1" style={{ marginTop: 14, marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("fournisseurs.informationsTitle")}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>{t("fournisseurs.colTelephone")}</span>
          <span>{fournisseur.telephone || "—"}</span>
        </div>
        {fournisseur.notes && (
          <div style={{ fontSize: 13, padding: "8px 0 0", color: "var(--muted)" }}>{fournisseur.notes}</div>
        )}
      </div>

      <aside className="sb-split-aside">
      <div className="sb-detail-actions">
        <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/achats/fournisseurs/${fournisseur.id}/modifier`)}>
          <Pencil size={15} /> {t("fournisseurs.modifier")}
        </button>
        {fournisseur.actif === false ? (
          <button className="sb-btn sb-btn-ghost" onClick={reactiver}>
            <RotateCcw size={15} /> {t("fournisseurs.reactiver")}
          </button>
        ) : (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={desactiver}>
            <UserX size={15} /> {t("fournisseurs.desactiver")}
          </button>
        )}
      </div>
      </aside>

      <div className="sb-card sb-split-col-1" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("fournisseurs.historiqueCommandesTitle")}</div>
        {commandes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("fournisseurs.aucuneCommande")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("dashboard.colNumero")}</th>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("commandesFournisseurs.colStatut")}</th>
              </tr>
            </thead>
            <tbody>
              {commandes.map((c) => (
                <tr key={c.id} className="sb-row-clickable" onClick={() => router.push(`/achats/commandes/${c.id}`)}>
                  <td className="sb-mono" data-label={t("dashboard.colNumero")}>{c.numero}</td>
                  <td data-label={t("dashboard.colDate")}>{new Date(c.date_commande).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td data-label={t("commandesFournisseurs.colStatut")}>
                    <span className={`sb-badge ${STATUT_BADGE_CLASS[c.statut]}`}>{t(`commandesFournisseurs.statut.${c.statut}`)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="sb-card sb-split-col-1">
        <div className="sb-section-title">{t("fournisseurs.historiquePaiementsTitle")}</div>
        {paiements.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("fournisseurs.aucunPaiement")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("commandesFournisseurs.colCommande")}</th>
                <th>{t("commandesFournisseurs.colMouvement")}</th>
                <th style={{ textAlign: "right" }}>{t("commandesFournisseurs.colMontant")}</th>
              </tr>
            </thead>
            <tbody>
              {paiements.map((p) => (
                <tr key={p.id}>
                  <td data-label={t("dashboard.colDate")}>{new Date(p.date_paiement).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td data-label={t("commandesFournisseurs.colCommande")}>
                    <Link href={`/achats/commandes/${p.commande_fournisseur_id}`} style={{ textDecoration: "underline" }}>
                      {p.commandes_fournisseurs?.numero}
                    </Link>
                  </td>
                  <td data-label={t("commandesFournisseurs.colMouvement")}>
                    <span className={`sb-badge ${p.sens === "entree" ? "sb-badge-emerald" : "sb-badge-muted"}`}>
                      {t(p.sens === "entree" ? "commandesFournisseurs.sensRemboursement" : "commandesFournisseurs.sensPaiement")}
                    </span>
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right", color: p.sens === "entree" ? "var(--emerald)" : undefined }} data-label={t("commandesFournisseurs.colMontant")}>
                    {fmt(p.montant)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </div>
    </div>
  );
}
