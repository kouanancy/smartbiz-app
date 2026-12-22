"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronRight } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
} from "recharts";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, fmtCompact as fmtCompactBase, shouldCompactLabels, monthLabel, dateLocale } from "@/lib/format";
import useElementWidth from "@/lib/useElementWidth";
import { THEMES } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import OnboardingTour from "@/components/OnboardingTour";

function buildEvolution(commandes, mode, lang, t) {
  const now = new Date();
  if (mode === "mois") {
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const weeksCount = Math.ceil(daysInMonth / 7);
    const buckets = Array.from({ length: weeksCount }, (_, i) => ({ label: t("dashboard.semaine", { n: i + 1 }), ca: 0 }));
    commandes.forEach((c) => {
      const d = new Date(c.created_at);
      if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
        const w = Math.min(weeksCount, Math.ceil(d.getDate() / 7));
        buckets[w - 1].ca += c.ca - (c.remise_montant || 0);
      }
    });
    return buckets;
  }
  const monthsBack = mode === "trimestre" ? 3 : 6;
  const buckets = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setMonth(d.getMonth() - i);
    buckets.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: monthLabel(d, lang), ca: 0 });
  }
  commandes.forEach((c) => {
    const d = new Date(c.created_at);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const b = buckets.find((x) => x.key === key);
    // Net de la remise (commandes.remise_montant) — jamais compté dans
    // commandes.ca lui-même (qui reste le total brut des articles, voir
    // README.md, section Remise), exactement comme les frais de
    // livraison, jamais inclus ici non plus.
    if (b) b.ca += c.ca - (c.remise_montant || 0);
  });
  return buckets;
}

// Étiquette de valeur affichée en permanence au-dessus de chaque barre
// (jamais seulement au survol de la souris) — recharts calcule x/y/width
// d'après la barre réellement dessinée, on centre juste le texte dessus
// avec un léger décalage vertical. Valeurs nulles ignorées : un "0" sur
// chaque semaine/mois sans commande surchargerait le graphique sans rien
// apporter.
function renderBarValueLabel(formatter, color) {
  return function BarValueLabel({ x, y, width, value }) {
    if (!value) return null;
    return (
      <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={10} fontFamily='"IBM Plex Mono", monospace' fill={color}>
        {formatter(value)}
      </text>
    );
  };
}

export default function DashboardPage() {
  const { business, setBusiness } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const fmtCompact = (n) => fmtCompactBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const [commandes, setCommandes] = useState([]);
  const [articles, setArticles] = useState([]);
  const [nbClients, setNbClients] = useState(0);
  const [loading, setLoading] = useState(true);
  const [intervalMode, setIntervalMode] = useState("trimestre");

  const accent = THEMES[business?.theme_key || "orange"].accent;

  useEffect(() => {
    if (!business?.id) return;
    let active = true;

    async function load() {
      setLoading(true);
      // Bornée aux 7 derniers mois (jamais affichée au-delà de 6 mois —
      // "Semestre", voir buildEvolution ci-dessus — marge d'un mois en plus
      // pour ne jamais perdre une commande en fin de mois selon le fuseau)
      // : évite de recharger tout l'historique de la boutique à chaque
      // ouverture du Dashboard, qui ne regarde jamais plus loin que ça
      // (buildEvolution, caDuMois/margeDuMois, dernieresCommandes) — aucun
      // changement du résultat affiché, uniquement du volume transféré.
      const depuis = new Date();
      depuis.setMonth(depuis.getMonth() - 7);
      const [commandesRes, articlesRes, clientsRes] = await Promise.all([
        supabase
          .from("commandes")
          .select("id, numero, created_at, ca, marge, remise_montant, clients(nom)")
          .eq("business_id", business.id)
          .eq("statut", "livree")
          .gte("created_at", depuis.toISOString())
          .order("created_at", { ascending: false }),
        // Un article désactivé n'est pas compté dans les indicateurs de
        // stock (voir supabase-articles-actif-migration.sql) — jamais
        // dans les alertes de rupture/seuil ci-dessous. Seules nom/stock/
        // seuil sont lues plus bas (jamais le reste de la fiche article,
        // image comprise) — select() réduit au strict nécessaire.
        supabase.from("articles").select("nom, stock, seuil").eq("business_id", business.id).eq("actif", true),
        supabase.from("clients").select("id", { count: "exact", head: true }).eq("business_id", business.id),
      ]);
      if (!active) return;
      setCommandes(commandesRes.data || []);
      setArticles(articlesRes.data || []);
      setNbClients(clientsRes.count || 0);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id]);

  const now = new Date();
  const isSameMonth = (iso) => {
    const d = new Date(iso);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  };
  const commandesDuMois = commandes.filter((c) => isSameMonth(c.created_at));
  // Nets de la remise (commandes.remise_montant) — montant réellement
  // encaissé/marge réellement dégagée, jamais le total brut des articles
  // (voir README.md, section Remise ; même traitement que les frais de
  // livraison, jamais comptés ici non plus).
  const caDuMois = commandesDuMois.reduce((s, c) => s + c.ca - (c.remise_montant || 0), 0);
  const margeDuMois = commandesDuMois.reduce((s, c) => s + c.marge - (c.remise_montant || 0), 0);
  const stockFaible = articles.filter((a) => a.stock <= a.seuil);
  const rupturesTriees = [...stockFaible].sort((a, b) => a.stock - b.stock);
  const tickerItems = [...rupturesTriees, ...rupturesTriees];

  const evolution = useMemo(
    () => buildEvolution(commandes, intervalMode, business?.langue, t),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t change de comportement en même temps que business?.langue
    [commandes, intervalMode, business?.langue]
  );
  const dernieresCommandes = commandes.slice(0, 5);
  const [chartRef, chartWidth] = useElementWidth();
  const compactLabels = shouldCompactLabels(
    evolution.map((b) => b.ca),
    evolution.length,
    business?.devise,
    chartWidth
  );

  // Visite guidée (components/OnboardingTour.js) : déclenchée une seule
  // fois, à la toute première arrivée sur ce Dashboard une fois les
  // données chargées (business.visite_guidee_vue encore à false — voir
  // supabase-visite-guidee-migration.sql), jamais pour un compte admin.
  // ?tour=1 (posé par le bouton "Revoir la visite guidée" de la page
  // Aide) la relance manuellement sans dépendre de cette colonne, et sans
  // jamais la repasser à false : revoir la visite n'annule pas le fait
  // qu'elle a déjà été vue une première fois.
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    if (loading || !business || business.is_admin) return;
    const forceTour = new URLSearchParams(window.location.search).get("tour") === "1";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window.location n'est lisible que côté client, ce déclenchement ponctuel (une fois les données chargées) ne peut pas se faire pendant le rendu
    if (forceTour || business.visite_guidee_vue === false) setTourOpen(true);
  }, [loading, business]);

  async function fermerTour() {
    setTourOpen(false);
    if (new URLSearchParams(window.location.search).get("tour") === "1") {
      router.replace("/dashboard");
    }
    if (business && !business.visite_guidee_vue) {
      const { data, error } = await supabase.from("businesses").update({ visite_guidee_vue: true }).eq("id", business.id).select().single();
      // Toujours logué en détail (jamais un échec silencieux) : c'est
      // précisément ce qui a caché le bug du GRANT UPDATE manquant sur
      // cette colonne avant correctif (voir
      // supabase-visite-guidee-migration.sql) — la visite se réaffichait
      // à chaque arrivée sur le Dashboard sans aucune erreur visible.
      if (error) console.error("[dashboard] échec de l'enregistrement de la visite guidée vue :", error);
      if (!error && data) setBusiness(data);
    }
  }

  if (loading) return <p className="sb-sub">{t("dashboard.loading")}</p>;

  return (
    <div className="sb-page-wide">
      <h1 className="sb-h1">{t("dashboard.title")}</h1>
      <p className="sb-sub">{t("dashboard.subtitle")}</p>

      <div className="sb-grid-stats">
        <div className="sb-card">
          <div className="sb-stat-label">{t("dashboard.ca")}</div>
          <div className="sb-stat-value" style={{ color: accent }}>
            {fmt(caDuMois)}
          </div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("dashboard.marge")}</div>
          <div className="sb-stat-value" style={{ color: "var(--emerald)" }}>
            {fmt(margeDuMois)}
          </div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("dashboard.clients")}</div>
          <div className="sb-stat-value" style={{ color: "var(--ink)" }}>
            {nbClients}
          </div>
        </div>
      </div>

      <div className="sb-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div className="sb-section-title" style={{ margin: 0 }}>
            {t("dashboard.evolution")}
          </div>
          <div className="sb-toggle-group">
            {[
              { key: "mois", label: t("dashboard.mois") },
              { key: "trimestre", label: t("dashboard.trimestre") },
              { key: "semestre", label: t("dashboard.semestre") },
            ].map((opt) => (
              <button
                key={opt.key}
                className={`sb-toggle-item${intervalMode === opt.key ? " active" : ""}`}
                onClick={() => setIntervalMode(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div ref={chartRef}>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={evolution} margin={{ top: 22, right: 10, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} width={40} />
              <Tooltip
                formatter={(v) => fmt(v)}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
              />
              <Bar dataKey="ca" fill={accent} radius={[5, 5, 0, 0]}>
                <LabelList dataKey="ca" content={renderBarValueLabel(compactLabels ? fmtCompact : fmt, accent)} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="sb-dash-split">
        <div className="sb-card">
          <div className="sb-section-title">{t("dashboard.dernieresCommandes")}</div>
          {dernieresCommandes.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("dashboard.aucuneCommande")}</p>
          ) : (
            <table className="sb-table sb-table-cards">
              <thead>
                <tr>
                  <th>{t("dashboard.colNumero")}</th>
                  <th>{t("dashboard.colCliente")}</th>
                  <th>{t("dashboard.colDate")}</th>
                  <th style={{ textAlign: "right" }}>{t("dashboard.colCa")}</th>
                </tr>
              </thead>
              <tbody>
                {dernieresCommandes.map((c) => (
                  <tr key={c.id}>
                    <td className="sb-mono" data-label={t("dashboard.colNumero")}>{c.numero}</td>
                    <td className="sb-nom-tronque" data-label={t("dashboard.colCliente")}>{c.clients?.nom ?? "—"}</td>
                    <td style={{ color: "var(--muted)" }} data-label={t("dashboard.colDate")}>{new Date(c.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                    <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("dashboard.colCa")}>{fmt(c.ca)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Link href="/commandes" className="sb-btn sb-btn-ghost" style={{ marginTop: 14 }}>
            {t("dashboard.voirCommandes")} <ChevronRight size={14} />
          </Link>
        </div>

        <div className="sb-card">
          <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={16} color="var(--amber)" /> {t("dashboard.presqueRupture")}
          </div>
          {rupturesTriees.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("dashboard.aucuneAlerte")}</p>
          ) : (
            <div className="sb-ticker">
              <div
                className="sb-ticker-track"
                style={{ animationDuration: `${Math.max(6, rupturesTriees.length * 3)}s` }}
              >
                {tickerItems.map((a, i) => (
                  <div className="sb-ticker-item" key={i}>
                    <span>{a.nom}</span>
                    {a.stock === 0 ? (
                      <span className="sb-badge sb-badge-coral">{t("common.badgeRupture")}</span>
                    ) : (
                      <span className="sb-badge sb-badge-amber">{t("dashboard.restant", { n: a.stock })}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          <Link href="/articles" className="sb-btn sb-btn-ghost" style={{ marginTop: 14 }}>
            {t("dashboard.voirStock")} <ChevronRight size={14} />
          </Link>
        </div>
      </div>

      <OnboardingTour open={tourOpen} onClose={fermerTour} t={t} />
    </div>
  );
}
