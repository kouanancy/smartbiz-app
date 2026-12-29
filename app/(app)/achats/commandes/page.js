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

const STATUTS = ["tous", "brouillon", "commandee", "partiellement_recue", "recue", "annulee"];
const STATUT_BADGE_CLASS = {
  brouillon: "sb-badge-amber",
  commandee: "sb-badge-amber",
  partiellement_recue: "sb-badge-amber",
  recue: "sb-badge-emerald",
  annulee: "sb-badge-coral",
};

export default function CommandesFournisseursPage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [commandes, setCommandes] = useState([]);
  const [fournisseurs, setFournisseurs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [statutFiltre, setStatutFiltre] = useState("tous");
  const [fournisseurFiltre, setFournisseurFiltre] = useState("tous");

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
    if (!business?.id) return;
    supabase.from("fournisseurs").select("id, nom").eq("business_id", business.id).order("nom").then(({ data }) => setFournisseurs(data || []));
  }, [business?.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- un changement de filtre doit revenir à la première page, jamais pendant le rendu lui-même
    setPage(0);
  }, [statutFiltre, fournisseurFiltre]);

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      let query = supabase
        .from("commandes_fournisseurs")
        .select("*, fournisseurs(nom), commande_fournisseur_lignes(quantite_commandee, cout_unitaire_prevu, articles(image_url)), commande_fournisseur_frais(montant)", { count: "exact" })
        .eq("business_id", business.id);
      if (statutFiltre !== "tous") query = query.eq("statut", statutFiltre);
      if (fournisseurFiltre !== "tous") query = query.eq("fournisseur_id", fournisseurFiltre);
      if (qDebounced) query = query.ilike("numero", `%${qDebounced}%`);
      const { data, count } = await query.order("created_at", { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      setCommandes(data || []);
      setTotalCount(count || 0);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, statutFiltre, fournisseurFiltre, qDebounced]);

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/achats")}>
        <ArrowLeft size={15} /> {t("achats.backToChooser")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("commandesFournisseurs.title")}</h1>
          <p className="sb-sub">{t("commandesFournisseurs.subtitleCount", { n: totalCount })}</p>
        </div>
        <button className="sb-btn sb-btn-primary" onClick={() => router.push("/achats/commandes/nouvelle")}>
          <Plus size={14} /> {t("commandesFournisseurs.nouvelle")}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 14, marginBottom: 14 }}>
        <ClearableInput
          wrapStyle={{ maxWidth: 240, flex: 1, minWidth: 180 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("commandesFournisseurs.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          clearLabel={t("common.clearField")}
        />
        <select className="sb-input" style={{ width: "auto" }} value={statutFiltre} onChange={(e) => setStatutFiltre(e.target.value)}>
          {STATUTS.map((s) => (
            <option key={s} value={s}>{s === "tous" ? t("commandesFournisseurs.tousStatuts") : t(`commandesFournisseurs.statut.${s}`)}</option>
          ))}
        </select>
        <select className="sb-input" style={{ width: "auto" }} value={fournisseurFiltre} onChange={(e) => setFournisseurFiltre(e.target.value)}>
          <option value="tous">{t("commandesFournisseurs.tousFournisseurs")}</option>
          {fournisseurs.map((f) => (
            <option key={f.id} value={f.id}>{f.nom}</option>
          ))}
        </select>
      </div>

      <div className="sb-card">
        {commandes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("commandesFournisseurs.aucuneCommande")}</p>
        ) : (
          <>
            <div className="sb-order-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>{t("dashboard.colNumero")}</th>
                    <th>{t("dashboard.colDate")}</th>
                    <th>{t("achats.colFournisseur")}</th>
                    <th style={{ textAlign: "right" }}>{t("achats.colTotal")}</th>
                    <th>{t("commandesFournisseurs.colStatut")}</th>
                  </tr>
                </thead>
                <tbody>
                  {commandes.map((c) => {
                    const total = (c.commande_fournisseur_lignes || []).reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + (c.commande_fournisseur_frais || []).reduce((s, f) => s + f.montant, 0);
                    return (
                      <tr
                        key={c.id}
                        className="sb-row-clickable"
                        onClick={() => router.push(`/achats/commandes/${c.id}`)}
                        style={c.statut === "annulee" ? { opacity: 0.55 } : undefined}
                      >
                        <td className="sb-mono">{c.numero}</td>
                        <td>{new Date(c.date_commande).toLocaleDateString(dateLocale(business?.langue))}</td>
                        <td className="sb-nom-tronque">{c.fournisseurs?.nom || "—"}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }}>{fmt(total)}</td>
                        <td>
                          <span className={`sb-badge ${STATUT_BADGE_CLASS[c.statut]}`}>{t(`commandesFournisseurs.statut.${c.statut}`)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="sb-order-list">
              {commandes.map((c) => {
                const lignes = c.commande_fournisseur_lignes || [];
                const total = lignes.reduce((s, l) => s + l.quantite_commandee * l.cout_unitaire_prevu, 0) + (c.commande_fournisseur_frais || []).reduce((s, f) => s + f.montant, 0);
                const photos = lignes.filter((l) => l.articles?.image_url).slice(0, 3);
                return (
                  <div
                    key={c.id}
                    className="sb-order-row"
                    onClick={() => router.push(`/achats/commandes/${c.id}`)}
                    style={c.statut === "annulee" ? { opacity: 0.55 } : undefined}
                  >
                    <div className="sb-order-row-left">
                      {photos.length > 0 && (
                        <div className="sb-order-row-photo-stack">
                          {photos.map((l, i) => (
                            <div key={i} className="sb-article-photo sb-article-photo-xs">
                              <img src={l.articles.image_url} alt="" />
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="sb-order-row-text">
                        <span className="sb-order-row-numero">{c.numero}</span>
                        <span className="sb-order-row-meta">
                          {c.fournisseurs?.nom || "—"}
                          {" · "}
                          {new Date(c.date_commande).toLocaleDateString(dateLocale(business?.langue))}
                          {" · "}
                          {lignes.length} {t("achats.colNbArticles")}
                        </span>
                      </div>
                    </div>
                    <div className="sb-order-row-right">
                      <span className="sb-order-row-montant">{fmt(total)}</span>
                      <span className="sb-order-row-badges">
                        <span className={`sb-badge ${STATUT_BADGE_CLASS[c.statut]}`} style={{ fontSize: 10.5 }}>
                          {t(`commandesFournisseurs.statut.${c.statut}`)}
                        </span>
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
