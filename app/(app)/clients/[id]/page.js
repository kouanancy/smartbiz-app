"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, RotateCcw, Trash2, UserX } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";

export default function ClientDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [client, setClient] = useState(undefined);
  const [stats, setStats] = useState({ count: 0, total: 0 });
  const [historique, setHistorique] = useState({ dernierAchat: null, produitFavori: null });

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

  return (
    <div className="sb-page-detail">
      <button className="sb-back-link" onClick={() => router.push("/clients")}>
        <ArrowLeft size={15} /> {t("clients.detailBackToList")}
      </button>

      <div className="sb-card" style={{ maxWidth: 480 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
          <div className="sb-section-title" style={{ fontSize: 18, margin: 0 }}>
            {client.nom}
          </div>
          {desactive ? (
            <span className="sb-badge sb-badge-amber">{t("common.badgeDesactive")}</span>
          ) : (
            <span className="sb-badge sb-badge-emerald">{t("common.badgeActif")}</span>
          )}
        </div>

        <div className="sb-detail-field-grid" style={{ marginTop: 16, marginBottom: 4 }}>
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

        <div className="sb-detail-actions">
          <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/clients/${client.id}/modifier`)}>
            <Pencil size={15} /> {t("clients.modifier")}
          </button>
          {desactive ? (
            <button className="sb-btn sb-btn-ghost" onClick={reactiverClient}>
              <RotateCcw size={15} /> {t("clients.reactiver")}
            </button>
          ) : stats.count === 0 ? (
            <button className="sb-btn sb-btn-ghost" style={{ color: "var(--coral)" }} onClick={supprimerClient}>
              <Trash2 size={15} /> {t("clients.supprimer")}
            </button>
          ) : (
            <button className="sb-btn sb-btn-ghost" onClick={desactiverClient}>
              <UserX size={15} /> {t("clients.desactiver")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
