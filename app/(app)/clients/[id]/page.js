"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, RotateCcw, Trash2, UserX } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import Pagination from "@/components/Pagination";

const STATUT_BADGE_CLASS = {
  en_attente: "sb-badge-amber",
  livree: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

export default function ClientDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [client, setClient] = useState(undefined);
  const [stats, setStats] = useState({ count: 0, total: 0 });
  const [historique, setHistorique] = useState({ dernierAchat: null, produitFavori: null });
  const [commandes, setCommandes] = useState([]);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  async function chargerClient() {
    const { data } = await supabase.from("clients").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle();
    setClient(data || null);
  }

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [, commandesRes, achatsRes] = await Promise.all([
        chargerClient(),
        supabase.from("commandes").select("ca, remise_montant").eq("business_id", business.id).eq("client_id", params.id),
        // Historique enrichi (dernier achat, produit favori) : uniquement
        // les commandes livrées, comme partout ailleurs dans l'app (une
        // commande en attente ou annulée n'a jamais été "achetée"). Jointure
        // commande_lignes -> commandes!inner(...) exactement comme dans
        // app/(app)/articles/[id]/page.js (stock réservé), seul le statut
        // filtré diffère ('livree' ici, 'en_attente' là-bas). offert = false :
        // un cadeau n'est jamais un achat, ni pour la date du dernier achat
        // ni pour le produit favori (voir supabase-articles-offerts-migration.sql).
        supabase
          .from("commande_lignes")
          .select("quantite, articles(nom), commandes!inner(business_id, client_id, statut, created_at)")
          .eq("commandes.business_id", business.id)
          .eq("commandes.client_id", params.id)
          .eq("commandes.statut", "livree")
          .eq("offert", false),
      ]);
      if (!active) return;
      const lignes = commandesRes.data || [];
      // Net de la remise, comme partout ailleurs où un total "CA" est
      // agrégé (voir README.md, section Remise).
      setStats({ count: lignes.length, total: lignes.reduce((s, c) => s + c.ca - (c.remise_montant || 0), 0) });

      let dernierAchat = null;
      const quantitesParArticle = new Map();
      (achatsRes.data || []).forEach((ligne) => {
        const createdAt = ligne.commandes?.created_at;
        if (createdAt && (!dernierAchat || createdAt > dernierAchat)) dernierAchat = createdAt;
        const nom = ligne.articles?.nom;
        if (!nom) return;
        quantitesParArticle.set(nom, (quantitesParArticle.get(nom) || 0) + ligne.quantite);
      });
      let produitFavori = null;
      let quantiteMax = 0;
      quantitesParArticle.forEach((quantite, nom) => {
        if (quantite > quantiteMax) {
          quantiteMax = quantite;
          produitFavori = nom;
        }
      });
      setHistorique({ dernierAchat, produitFavori });
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargerClient ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente pour ces mêmes valeurs
  }, [business?.id, params.id]);

  // Historique de commandes de ce client — liste de consultation, paginée
  // à 10 comme toutes les listes de l'app, aucune action (voir app/(app)/
  // commandes/[id]/page.js pour la même règle sur les acomptes/retours).
  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const { data, count } = await supabase
        .from("commandes")
        .select("id, numero, created_at, statut, ca, remise_montant", { count: "exact" })
        .eq("business_id", business.id)
        .eq("client_id", params.id)
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      setCommandes(data || []);
      setTotalCount(count || 0);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id, page]);

  async function desactiverClient() {
    const { error } = await supabase.from("clients").update({ actif: false }).eq("id", client.id);
    if (error) {
      window.alert(t("clients.desactiverError", { message: error.message }));
      return;
    }
    chargerClient();
  }

  async function reactiverClient() {
    const { error } = await supabase.from("clients").update({ actif: true }).eq("id", client.id);
    if (error) {
      window.alert(t("clients.reactiverError", { message: error.message }));
      return;
    }
    chargerClient();
  }

  async function supprimerClient() {
    const confirmed = window.confirm(t("clients.confirmDelete", { nom: client.nom }));
    if (!confirmed) return;
    const { error } = await supabase.from("clients").delete().eq("id", client.id);
    if (error) {
      if (error.code === "23503") {
        window.alert(t("clients.deleteLinkedError", { nom: client.nom }));
      } else {
        window.alert(t("clients.deleteGenericError", { message: error.message }));
      }
      return;
    }
    router.push("/clients");
  }

  if (client === undefined) return <p className="sb-sub">{t("common.loading")}</p>;

  if (client === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/clients")}>
          <ArrowLeft size={15} /> {t("clients.detailBackToList")}
        </button>
        <p className="sb-sub">{t("clients.detailNotFound")}</p>
      </div>
    );
  }

  const desactive = client.actif === false;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/clients")}>
        <ArrowLeft size={15} /> {t("clients.detailBackToList")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 18 }}>
        <h1 className="sb-h1">{client.nom}</h1>
        {desactive ? (
          <span className="sb-badge sb-badge-amber" style={{ fontSize: 13, padding: "7px 12px" }}>{t("common.badgeDesactive")}</span>
        ) : (
          <span className="sb-badge sb-badge-emerald" style={{ fontSize: 13, padding: "7px 12px" }}>{t("common.badgeActif")}</span>
        )}
      </div>

      <div className="sb-split">

      <div className="sb-card sb-split-col-1">
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("clients.historiqueCommandesTitle")}</div>
        {commandes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("clients.aucuneCommandeClient")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("dashboard.colNumero")}</th>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("commandes.colStatut")}</th>
                <th style={{ textAlign: "right" }}>{t("commandes.colCa")}</th>
              </tr>
            </thead>
            <tbody>
              {commandes.map((c) => (
                <tr key={c.id} className="sb-row-clickable" onClick={() => router.push(`/commandes/${c.id}`)}>
                  <td className="sb-mono" data-label={t("dashboard.colNumero")}>{c.numero}</td>
                  <td data-label={t("dashboard.colDate")}>{new Date(c.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td data-label={t("commandes.colStatut")}>
                    <span className={`sb-badge ${STATUT_BADGE_CLASS[c.statut] || "sb-badge-amber"}`}>
                      {t(`common.commandeStatut.${c.statut}`) || c.statut}
                    </span>
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("commandes.colCa")}>{fmt(c.ca - (c.remise_montant || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>

      <aside className="sb-split-aside">
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("clients.informationsTitle")}</div>
        <div className="sb-detail-field-grid">
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colTelephone")}
            </div>
            <div className="sb-mono" style={{ fontSize: 14, fontWeight: 600 }}>{client.telephone}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colAdresse")}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{client.adresse || "—"}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colEmail")}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{client.email || "—"}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colCommandes")}
            </div>
            <div className="sb-mono" style={{ fontSize: 14, fontWeight: 600 }}>{stats.count}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colTotalAchats")}
            </div>
            <div className="sb-mono" style={{ fontSize: 14, fontWeight: 600 }}>{fmt(stats.total)}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colDernierAchat")}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {historique.dernierAchat ? new Date(historique.dernierAchat).toLocaleDateString(dateLocale(business?.langue)) : "—"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("clients.colProduitFavori")}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{historique.produitFavori || "—"}</div>
          </div>
        </div>
      </div>

      <div className="sb-detail-actions">
        <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/clients/${client.id}/modifier`)}>
          <Pencil size={15} /> {t("clients.modifier")}
        </button>
        {desactive ? (
          <button className="sb-btn sb-btn-ghost" onClick={reactiverClient}>
            <RotateCcw size={15} /> {t("clients.reactiver")}
          </button>
        ) : stats.count === 0 ? (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={supprimerClient}>
            <Trash2 size={15} /> {t("clients.supprimer")}
          </button>
        ) : (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={desactiverClient}>
            <UserX size={15} /> {t("clients.desactiver")}
          </button>
        )}
      </div>
      </aside>

      </div>
    </div>
  );
}
