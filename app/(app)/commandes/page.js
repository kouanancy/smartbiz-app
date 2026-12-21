"use client";

import { useCallback, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import { exportToExcel, dateFichier } from "@/lib/exportExcel";
import { quantiteRetourneeParLigne, statutRetourCommande } from "@/lib/retours";
import Pagination from "@/components/Pagination";

const STATUT_BADGE_CLASS = {
  en_attente: "sb-badge-amber",
  livree: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

// Clés valides du filtre statut de cette page (voir filtresStatut plus
// bas, qui ne diffère que par les libellés traduits) — constante stable
// au niveau module, pour que le useEffect de lecture de ?statut= (voir
// plus bas) n'ait pas besoin d'attendre le premier rendu pour connaître
// les valeurs acceptées.
const FILTRES_STATUT_KEYS = ["toutes", "en_attente", "livree"];

// Réduit aux colonnes réellement lues par cette page (liste ET export
// Excel ci-dessous, qui partagent cette même sélection) : ni les
// coordonnées du client au-delà de son nom, ni le prix/coût/photo de
// chaque article vendu, ni le montant de chaque acompte (seul son statut
// sert à afficher le badge « Réservée ») n'y apparaissent jamais — ce qui
// suit reste la même sélection qu'avant pour toute colonne réellement
// utilisée, seules les colonnes inutiles ont été retirées.
const COMMANDE_SELECT =
  "*, clients(nom), commande_lignes(id, quantite, offert, articles(nom, unite)), commande_acomptes(statut), retours(id, retour_lignes(commande_ligne_id, quantite))";

export default function CommandesPage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const [commandes, setCommandes] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [nbEnAttente, setNbEnAttente] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filtreStatut, setFiltreStatut] = useState("toutes");
  // Indépendant du filtre statut (une source n'est pas un statut) —
  // combiné avec lui, jamais mélangé dans la même rangée de pastilles.
  const [filtreBoutiqueEnLigne, setFiltreBoutiqueEnLigne] = useState(false);

  // Filtres statut + source appliqués côté serveur — partagés entre le
  // chargement paginé et l'export Excel, qui doivent respecter les mêmes
  // filtres.
  const appliquerFiltreStatut = useCallback(
    (query) => {
      let q = filtreStatut === "toutes" ? query : query.eq("statut", filtreStatut);
      if (filtreBoutiqueEnLigne) q = q.eq("source", "boutique_en_ligne");
      return q;
    },
    [filtreStatut, filtreBoutiqueEnLigne]
  );

  // Destination du rappel quotidien « Commandes à emballer » (voir
  // app/api/cron/commandes-a-emballer) : /commandes?statut=en_attente
  // ouvre directement cette page avec le filtre déjà réglé sur "En
  // attente", plutôt que sur "Toutes" par défaut. Lu une seule fois au
  // montage (window.location.search, jamais useSearchParams — même
  // principe déjà en place pour ?periode= sur Trésorerie et ?tour= sur le
  // Dashboard) puis retiré de l'URL une fois appliqué, pour ne pas
  // re-déclencher si la page est rafraîchie/partagée.
  useEffect(() => {
    const statutParam = new URLSearchParams(window.location.search).get("statut");
    if (FILTRES_STATUT_KEYS.includes(statutParam)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- window.location n'est lisible que côté client, ce déclenchement ponctuel (au montage) ne peut pas se faire pendant le rendu
      setFiltreStatut(statutParam);
      router.replace("/commandes");
    }
  }, [router]);

  // Compteur "en attente" du badge, toujours global (indépendant du filtre
  // statut affiché).
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    supabase
      .from("commandes")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("statut", "en_attente")
      .then(({ count }) => {
        if (active) setNbEnAttente(count || 0);
      });
    return () => {
      active = false;
    };
  }, [business?.id]);

  // Page courante des commandes, filtrée par statut côté serveur.
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      const { data, count } = await appliquerFiltreStatut(
        supabase.from("commandes").select(COMMANDE_SELECT, { count: "exact" }).eq("business_id", business.id)
      )
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      const total = count || 0;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (page > 0 && page >= totalPages) {
        setPage(totalPages - 1);
        return;
      }
      setCommandes(data || []);
      setTotalCount(total);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, appliquerFiltreStatut]);

  const filtresStatut = [
    { key: "toutes", label: t("common.toutes") },
    { key: "en_attente", label: t("common.commandeStatut.en_attente") },
    { key: "livree", label: t("commandes.filterLivrees") },
  ];

  // L'export doit couvrir tout l'historique filtré, pas seulement la page
  // affichée à l'écran — nouvelle requête dédiée, sans pagination.
  async function exporterExcel() {
    const { data } = await appliquerFiltreStatut(
      supabase.from("commandes").select(COMMANDE_SELECT).eq("business_id", business.id)
    ).order("created_at", { ascending: false });
    const rows = (data || []).map((c) => ({
      [t("dashboard.colNumero")]: c.numero,
      [t("dashboard.colDate")]: new Date(c.created_at).toLocaleDateString(dateLocale(business?.langue)),
      [t("commandes.colCliente")]: c.clients?.nom ?? "—",
      // Cadeaux marqués explicitement dans le texte — jamais confondus
      // avec un article vendu, y compris dans cet export comptable (voir
      // supabase-articles-offerts-migration.sql).
      [t("commandes.colArticles")]: c.commande_lignes
        .map(
          (l) =>
            `${l.articles?.nom ?? "—"} ×${l.quantite} ${uniteLabel(l.articles?.unite)}${l.offert ? ` (${t("commandes.exportOffert")})` : ""}`
        )
        .join(", "),
      [t("commandes.colCa")]: c.ca,
      [t("commandes.colMargeReelle")]: c.marge,
      [t("commandes.colStatut")]: t(`common.commandeStatut.${c.statut}`) || c.statut,
    }));
    exportToExcel(`commandes-${dateFichier()}.xlsx`, "Commandes", rows);
  }

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("commandes.title")}</h1>
          <p className="sb-sub">{t("commandes.subtitle", { n: totalCount })}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button className="sb-btn sb-btn-ghost" onClick={exporterExcel}>
            <FileSpreadsheet size={14} /> {t("common.exporterExcel")}
          </button>
          <span className="sb-badge sb-badge-amber" style={{ fontSize: 12.5, padding: "6px 10px" }}>
            {t("commandes.nbEnAttente", { n: nbEnAttente })}
          </span>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "14px 0" }}>
        <div className="sb-toggle-group" style={{ flexWrap: "wrap", display: "inline-flex" }}>
          {filtresStatut.map((opt) => (
            <button
              key={opt.key}
              className={`sb-toggle-item${filtreStatut === opt.key ? " active" : ""}`}
              onClick={() => {
                setFiltreStatut(opt.key);
                setPage(0);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {business?.module_boutique_en_ligne_actif && (
          <div className="sb-toggle-group" style={{ display: "inline-flex" }}>
            <button
              className={`sb-toggle-item${filtreBoutiqueEnLigne ? " active" : ""}`}
              onClick={() => {
                setFiltreBoutiqueEnLigne((v) => !v);
                setPage(0);
              }}
            >
              {t("commandes.filtreBoutiqueEnLigne")}
            </button>
          </div>
        )}
      </div>

      <div className="sb-card">
        <div className="sb-table-scroll">
          <table className="sb-table">
            <thead>
              <tr>
                <th>{t("dashboard.colNumero")}</th>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("commandes.colCliente")}</th>
                <th>{t("commandes.colStatut")}</th>
                <th style={{ textAlign: "right" }}>{t("commandes.colCa")}</th>
              </tr>
            </thead>
            <tbody>
              {commandes.map((c) => {
                const statutRetour = statutRetourCommande(c, quantiteRetourneeParLigne(c.retours));
                return (
                  <tr
                    key={c.id}
                    className="sb-row-clickable"
                    onClick={() => router.push(`/commandes/${c.id}`)}
                    style={c.statut === "annulee" ? { opacity: 0.55 } : undefined}
                  >
                    <td className="sb-mono">{c.numero}</td>
                    <td>{new Date(c.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td className="sb-nom-tronque">
                      {c.clients?.nom ?? "—"}
                      {c.source === "boutique_en_ligne" && (
                        <span className="sb-badge sb-badge-muted" style={{ marginLeft: 6, fontSize: 10.5 }}>
                          {t("commandes.badgeBoutiqueEnLigne", { reference: c.reference_externe })}
                        </span>
                      )}
                    </td>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className={`sb-badge ${STATUT_BADGE_CLASS[c.statut] || "sb-badge-amber"}`}>
                          {t(`common.commandeStatut.${c.statut}`) || c.statut}
                        </span>
                        {c.statut === "en_attente" && (c.commande_acomptes || []).some((a) => a.statut === "verse") && (
                          <span className="sb-badge sb-badge-muted">{t("commandes.reservee")}</span>
                        )}
                        {statutRetour !== "aucun" && (
                          <span className="sb-badge sb-badge-coral">{t(`commandes.retourStatut.${statutRetour}`)}</span>
                        )}
                      </span>
                    </td>
                    <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(c.ca)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>
    </div>
  );
}
