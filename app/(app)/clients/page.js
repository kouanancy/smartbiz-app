"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Plus, Search } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, initiales } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import { exportToExcel, dateFichier } from "@/lib/exportExcel";
import Pagination from "@/components/Pagination";
import ClearableInput from "@/components/ClearableInput";

export default function ClientsPage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const [clients, setClients] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [commandes, setCommandes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [showDesactives, setShowDesactives] = useState(false);

  // Recherche tapée au fil de l'eau, requêtée après une courte pause (300 ms)
  // pour ne pas interroger Supabase à chaque frappe — retour à la première
  // page à chaque nouvelle recherche.
  useEffect(() => {
    const id = setTimeout(() => {
      setQDebounced(q.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  // Recherche + "afficher les désactivés" appliqués côté serveur — partagé
  // entre le chargement paginé et l'export Excel, qui doivent respecter le
  // même filtre. actif est traité comme "vrai" tant qu'il n'est pas
  // explicitement à false (anciennes lignes sans valeur), comme avant.
  const appliquerFiltresClients = useCallback(
    (query) => {
      let q2 = query;
      if (!showDesactives) q2 = q2.or("actif.is.null,actif.eq.true");
      if (qDebounced) q2 = q2.ilike("nom", `%${qDebounced}%`);
      return q2;
    },
    [showDesactives, qDebounced]
  );

  // Statistiques par client (nombre de commandes, total des achats) et
  // détection de doublon de téléphone ont besoin de voir TOUTE la
  // boutique, pas seulement la page affichée — chargées à part, une seule
  // fois par boutique (rafraîchies après une mutation de client).
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    supabase
      .from("commandes")
      .select("client_id, ca, remise_montant")
      .eq("business_id", business.id)
      .then(({ data }) => {
        if (active) setCommandes(data || []);
      });
    return () => {
      active = false;
    };
  }, [business?.id]);

  // Page courante des clients, filtrée et recherchée côté serveur.
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      const { data, count } = await appliquerFiltresClients(
        supabase.from("clients").select("*", { count: "exact" }).eq("business_id", business.id)
      )
        .order("nom")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      const total = count || 0;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (page > 0 && page >= totalPages) {
        setPage(totalPages - 1);
        return;
      }
      setClients(data || []);
      setTotalCount(total);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, appliquerFiltresClients]);

  const stats = (id) => {
    const own = commandes.filter((c) => c.client_id === id);
    // Net de la remise, comme partout ailleurs où un total "CA" est
    // agrégé (voir README.md, section Remise) — jamais le total brut des
    // articles.
    return { count: own.length, total: own.reduce((s, c) => s + c.ca - (c.remise_montant || 0), 0) };
  };

  // L'export doit couvrir tous les clients filtrés, pas seulement la page
  // affichée à l'écran — nouvelle requête dédiée, sans pagination.
  async function exporterExcel() {
    const { data } = await appliquerFiltresClients(supabase.from("clients").select("*").eq("business_id", business.id)).order("nom");
    const rows = (data || []).map((c) => {
      const s = stats(c.id);
      return {
        [t("clients.colNom")]: c.nom,
        [t("clients.colTelephone")]: c.telephone,
        [t("clients.colAdresse")]: c.adresse || "",
        [t("clients.colEmail")]: c.email || "",
        [t("clients.colCommandes")]: s.count,
        [t("clients.colTotalAchats")]: s.total,
      };
    });
    exportToExcel(`clients-${dateFichier()}.xlsx`, "Clients", rows);
  }

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 className="sb-h1">{t("clients.title")}</h1>
          <p className="sb-sub">{t("clients.subtitleCount", { n: totalCount })}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="sb-btn sb-btn-ghost" onClick={exporterExcel}>
            <FileSpreadsheet size={14} /> {t("common.exporterExcel")}
          </button>
          <button className="sb-btn sb-btn-primary" onClick={() => router.push("/clients/nouveau")}>
            <Plus size={14} /> {t("clients.newClient")}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 14 }}>
        <ClearableInput
          wrapStyle={{ maxWidth: 280, flex: 1, minWidth: 220 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("clients.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          clearLabel={t("common.clearField")}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--muted)", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={showDesactives}
            onChange={(e) => {
              setShowDesactives(e.target.checked);
              setPage(0);
            }}
          />
          {t("clients.showDisabled")}
        </label>
      </div>

      <div className="sb-card">
        {clients.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("clients.aucunClient")}</p>
        ) : (
          <>
            {/* Tableau classique (≥681px) et liste de lignes compactes
                (≤680px, voir .sb-order-list/.sb-order-row dans
                globals.css), comme la liste des commandes. */}
            <div className="sb-order-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>{t("clients.colNom")}</th>
                    <th>{t("clients.colTelephone")}</th>
                    <th>{t("clients.colAdresse")}</th>
                    <th>{t("clients.colEmail")}</th>
                    <th style={{ textAlign: "right" }}>{t("clients.colCommandes")}</th>
                    <th style={{ textAlign: "right" }}>{t("clients.colTotalAchats")}</th>
                    <th>{t("clients.colStatut")}</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((c) => {
                    const s = stats(c.id);
                    const desactive = c.actif === false;
                    return (
                      <tr key={c.id} className="sb-row-clickable" onClick={() => router.push(`/clients/${c.id}`)} style={desactive ? { opacity: 0.55 } : undefined}>
                        <td className="sb-nom-tronque">{c.nom}</td>
                        <td className="sb-mono" style={{ color: "var(--muted)" }}>{c.telephone}</td>
                        <td className="sb-nom-tronque" style={{ color: "var(--muted)" }}>{c.adresse || "—"}</td>
                        <td className="sb-nom-tronque" style={{ color: "var(--muted)" }}>{c.email || "—"}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }}>{s.count}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(s.total)}</td>
                        <td>
                          {desactive ? (
                            <span className="sb-badge sb-badge-amber">{t("common.badgeDesactive")}</span>
                          ) : (
                            <span className="sb-badge sb-badge-emerald">{t("common.badgeActif")}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="sb-order-list">
              {clients.map((c) => {
                const s = stats(c.id);
                const desactive = c.actif === false;
                return (
                  <div
                    key={c.id}
                    className="sb-order-row"
                    onClick={() => router.push(`/clients/${c.id}`)}
                    style={desactive ? { opacity: 0.55 } : undefined}
                  >
                    <div className="sb-order-row-left">
                      <span className="sb-avatar-initiales">{initiales(c.nom)}</span>
                      <div className="sb-order-row-text">
                        <span className="sb-order-row-numero">{c.nom}</span>
                        <span className="sb-order-row-meta">{c.telephone || "—"}</span>
                      </div>
                    </div>
                    <div className="sb-order-row-right">
                      <span className="sb-order-row-montant">{fmt(s.total)}</span>
                      <span className="sb-order-row-badges">
                        {desactive ? (
                          <span className="sb-badge sb-badge-amber" style={{ fontSize: 10.5 }}>{t("common.badgeDesactive")}</span>
                        ) : (
                          <span className="sb-badge sb-badge-emerald" style={{ fontSize: 10.5 }}>{t("common.badgeActif")}</span>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>
    </div>
  );
}
