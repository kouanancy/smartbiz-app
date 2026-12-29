"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import Pagination from "@/components/Pagination";
import ClearableInput from "@/components/ClearableInput";

const STATUT_BADGE_CLASS = { brouillon: "sb-badge-amber", valide: "sb-badge-emerald" };

export default function InventairePage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [inventaires, setInventaires] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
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
        .from("inventaires")
        .select("*, inventaire_lignes(quantite_comptee, ecart)", { count: "exact" })
        .eq("business_id", business.id);
      if (statutFiltre !== "tous") query = query.eq("statut", statutFiltre);
      if (qDebounced) query = query.ilike("numero", `%${qDebounced}%`);
      const [{ data, count }, categoriesRes] = await Promise.all([
        query.order("created_at", { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1),
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
      ]);
      if (!active) return;
      setInventaires(data || []);
      setTotalCount(count || 0);
      setCategories(categoriesRes.data || []);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, statutFiltre, qDebounced]);

  const brouillonExistant = inventaires.find((i) => i.statut === "brouillon");

  function libellePerimetre(inv) {
    if (!inv.perimetre_categorie_ids || inv.perimetre_categorie_ids.length === 0) return t("inventaire.perimetreToutes");
    const noms = inv.perimetre_categorie_ids.map((id) => categories.find((c) => c.id === id)?.nom).filter(Boolean);
    return noms.join(", ") || t("inventaire.perimetreToutes");
  }

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/stock")}>
        <ArrowLeft size={15} /> {t("stock.backToLanding")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("inventaire.title")}</h1>
          <p className="sb-sub">{t("inventaire.subtitleCount", { n: totalCount })}</p>
        </div>
        {brouillonExistant ? (
          <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/inventaire/${brouillonExistant.id}`)}>
            {t("inventaire.reprendreBrouillon", { numero: brouillonExistant.numero })}
          </button>
        ) : (
          <button className="sb-btn sb-btn-primary" onClick={() => router.push("/inventaire/nouvelle")}>
            <Plus size={14} /> {t("inventaire.nouvelInventaire")}
          </button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 14, marginBottom: 14 }}>
        <ClearableInput
          wrapStyle={{ maxWidth: 240, flex: 1, minWidth: 180 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("inventaire.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          clearLabel={t("common.clearField")}
        />
        <select className={`sb-filtre-statut${statutFiltre !== "tous" ? " sb-filtre-statut-applique" : ""}`} value={statutFiltre} onChange={(e) => setStatutFiltre(e.target.value)}>
          {["tous", "brouillon", "valide"].map((s) => (
            <option key={s} value={s}>{s === "tous" ? t("inventaire.tousStatuts") : t("inventaire.filtreStatutOption", { label: t(`inventaire.statut.${s}`) })}</option>
          ))}
        </select>
      </div>

      <div className="sb-card">
        {inventaires.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("inventaire.aucunInventaire")}</p>
        ) : (
          <>
            <div className="sb-order-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>{t("dashboard.colNumero")}</th>
                    <th>{t("dashboard.colDate")}</th>
                    <th>{t("inventaire.colPerimetre")}</th>
                    <th style={{ textAlign: "right" }}>{t("inventaire.colNbComptes")}</th>
                    <th style={{ textAlign: "right" }}>{t("inventaire.colNbEcarts")}</th>
                    <th>{t("commandes.colStatut")}</th>
                  </tr>
                </thead>
                <tbody>
                  {inventaires.map((inv) => {
                    const lignes = inv.inventaire_lignes || [];
                    const nbComptes = lignes.filter((l) => l.quantite_comptee !== null).length;
                    const nbEcarts = lignes.filter((l) => l.ecart !== null && l.ecart !== 0).length;
                    return (
                      <tr key={inv.id} className="sb-row-clickable" onClick={() => router.push(`/inventaire/${inv.id}`)}>
                        <td className="sb-mono">{inv.numero}</td>
                        <td>{new Date(inv.date_inventaire).toLocaleDateString(dateLocale(business?.langue))}</td>
                        <td className="sb-nom-tronque">{libellePerimetre(inv)}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }}>{nbComptes}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }}>{inv.statut === "valide" ? nbEcarts : "—"}</td>
                        <td>
                          <span className={`sb-badge ${STATUT_BADGE_CLASS[inv.statut] || "sb-badge-amber"}`}>
                            {t(`inventaire.statut.${inv.statut}`)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="sb-order-list">
              {inventaires.map((inv) => {
                const lignes = inv.inventaire_lignes || [];
                const nbComptes = lignes.filter((l) => l.quantite_comptee !== null).length;
                const nbEcarts = lignes.filter((l) => l.ecart !== null && l.ecart !== 0).length;
                return (
                  <div key={inv.id} className="sb-order-row" onClick={() => router.push(`/inventaire/${inv.id}`)}>
                    <div className="sb-order-row-left">
                      <div className="sb-order-row-text">
                        <span className="sb-order-row-numero">{inv.numero}</span>
                        <span className="sb-order-row-meta">
                          {libellePerimetre(inv)}
                          {" · "}
                          {new Date(inv.date_inventaire).toLocaleDateString(dateLocale(business?.langue))}
                        </span>
                      </div>
                    </div>
                    <div className="sb-order-row-right">
                      <span className="sb-order-row-montant">
                        {inv.statut === "valide" ? t("inventaire.colNbEcarts") + " : " + nbEcarts : nbComptes + " " + t("inventaire.colNbComptes")}
                      </span>
                      <span className="sb-order-row-badges">
                        <span className={`sb-badge ${STATUT_BADGE_CLASS[inv.statut] || "sb-badge-amber"}`} style={{ fontSize: 10.5 }}>
                          {t(`inventaire.statut.${inv.statut}`)}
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
