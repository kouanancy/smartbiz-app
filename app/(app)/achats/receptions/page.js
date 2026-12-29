"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import Pagination from "@/components/Pagination";
import ClearableInput from "@/components/ClearableInput";

const STATUT_BADGE_CLASS = {
  brouillon: "sb-badge-amber",
  validee: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

// Total affiché dans l'historique : pour une réception déjà validée,
// frais_repartis porte le montant réel appliqué à chaque ligne (groupé ou
// non) -- pour un brouillon, pas encore calculé par valider_reception()
// (supabase-achats-approvisionnement-migration.sql), donc estimé ici à
// partir de frais_total (groupé) ou de la somme des frais_annexes saisis
// ligne par ligne (non groupé).
function totalReception(r) {
  const achats = (r.reception_lignes || []).reduce((s, l) => s + l.quantite * l.cout_unitaire, 0);
  if (r.statut === "brouillon") {
    const frais = r.frais_groupes ? r.frais_total : (r.reception_lignes || []).reduce((s, l) => s + (l.frais_annexes || 0), 0);
    return achats + frais;
  }
  return achats + (r.reception_lignes || []).reduce((s, l) => s + (l.frais_repartis || 0), 0);
}

// Volet "Réceptions" de la carte Achats et approvisionnement (voir
// app/(app)/achats/page.js, qui affiche désormais les trois volets --
// Commandes fournisseurs, Réceptions, Fournisseurs -- plutôt que
// d'afficher cette liste directement comme avant). Contenu inchangé.
export default function ReceptionsPage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [receptions, setReceptions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [statutFiltre, setStatutFiltre] = useState("tous");

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/articles");
  }, [business, router]);

  useEffect(() => {
    const id = setTimeout(() => {
      setQDebounced(q.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- un changement de filtre doit revenir à la première page, jamais pendant le rendu lui-même
    setPage(0);
  }, [statutFiltre]);

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      let query = supabase
        .from("receptions")
        .select("*, reception_lignes(quantite, cout_unitaire, frais_repartis, frais_annexes)", { count: "exact" })
        .eq("business_id", business.id);
      if (statutFiltre !== "tous") query = query.eq("statut", statutFiltre);
      if (qDebounced) query = query.or(`numero.ilike.%${qDebounced}%,fournisseur.ilike.%${qDebounced}%`);
      const { data, count } = await query.order("created_at", { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      setReceptions(data || []);
      setTotalCount(count || 0);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, statutFiltre, qDebounced]);

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/achats")}>
        <ArrowLeft size={15} /> {t("achats.backToChooser")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("achats.title")}</h1>
          <p className="sb-sub">{t("achats.subtitleCount", { n: totalCount })}</p>
        </div>
        <button className="sb-btn sb-btn-primary" onClick={() => router.push("/achats/nouvelle")}>
          <Plus size={14} /> {t("achats.nouvelleReception")}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 14, marginBottom: 14 }}>
        <ClearableInput
          wrapStyle={{ maxWidth: 240, flex: 1, minWidth: 180 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("achats.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          clearLabel={t("common.clearField")}
        />
        <select className={`sb-filtre-statut${statutFiltre !== "tous" ? " sb-filtre-statut-applique" : ""}`} value={statutFiltre} onChange={(e) => setStatutFiltre(e.target.value)}>
          {["tous", "brouillon", "validee", "annulee"].map((s) => (
            <option key={s} value={s}>{s === "tous" ? t("achats.tousStatuts") : t("achats.filtreStatutOption", { label: t(`achats.statut.${s}`) })}</option>
          ))}
        </select>
      </div>

      <div className="sb-card">
        {receptions.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("achats.aucuneReception")}</p>
        ) : (
          <>
            <div className="sb-order-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>{t("dashboard.colNumero")}</th>
                    <th>{t("dashboard.colDate")}</th>
                    <th>{t("achats.colFournisseur")}</th>
                    <th style={{ textAlign: "right" }}>{t("achats.colNbArticles")}</th>
                    <th style={{ textAlign: "right" }}>{t("achats.colTotal")}</th>
                    <th>{t("commandes.colStatut")}</th>
                  </tr>
                </thead>
                <tbody>
                  {receptions.map((r) => (
                    <tr
                      key={r.id}
                      className="sb-row-clickable"
                      onClick={() => router.push(`/achats/${r.id}`)}
                      style={r.statut === "annulee" ? { opacity: 0.55 } : undefined}
                    >
                      <td className="sb-mono">{r.numero}</td>
                      <td>{new Date(r.date_reception).toLocaleDateString(dateLocale(business?.langue))}</td>
                      <td className="sb-nom-tronque">{r.fournisseur || "—"}</td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>{(r.reception_lignes || []).length}</td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(totalReception(r))}</td>
                      <td>
                        <span className={`sb-badge ${STATUT_BADGE_CLASS[r.statut] || "sb-badge-amber"}`}>
                          {t(`achats.statut.${r.statut}`)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="sb-order-list">
              {receptions.map((r) => (
                <div
                  key={r.id}
                  className="sb-order-row"
                  onClick={() => router.push(`/achats/${r.id}`)}
                  style={r.statut === "annulee" ? { opacity: 0.55 } : undefined}
                >
                  <div className="sb-order-row-left">
                    <div className="sb-order-row-text">
                      <span className="sb-order-row-numero">{r.numero}</span>
                      <span className="sb-order-row-meta">
                        {r.fournisseur || "—"}
                        {" · "}
                        {new Date(r.date_reception).toLocaleDateString(dateLocale(business?.langue))}
                      </span>
                    </div>
                  </div>
                  <div className="sb-order-row-right">
                    <span className="sb-order-row-montant">{fmt(totalReception(r))}</span>
                    <span className="sb-order-row-badges">
                      <span className={`sb-badge ${STATUT_BADGE_CLASS[r.statut] || "sb-badge-amber"}`} style={{ fontSize: 10.5 }}>
                        {t(`achats.statut.${r.statut}`)}
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>
    </div>
  );
}
