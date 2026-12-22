"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import Pagination from "@/components/Pagination";
import ClearableInput from "@/components/ClearableInput";

// Volet "Fournisseurs" de la carte Achats et approvisionnement — fiche
// simple (nom, téléphone, pays, notes), désactivation plutôt que
// suppression (même principe que clients/articles), même structure de
// page que app/(app)/clients/page.js. Création et modification sur leur
// propre page (app/(app)/achats/fournisseurs/nouveau, .../[id]/modifier).
export default function FournisseursPage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [fournisseurs, setFournisseurs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [showDesactives, setShowDesactives] = useState(false);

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

  const appliquerFiltres = useCallback(
    (query) => {
      let q2 = query;
      if (!showDesactives) q2 = q2.eq("actif", true);
      if (qDebounced) q2 = q2.ilike("nom", `%${qDebounced}%`);
      return q2;
    },
    [showDesactives, qDebounced]
  );

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      const { data, count } = await appliquerFiltres(
        supabase.from("fournisseurs").select("*", { count: "exact" }).eq("business_id", business.id)
      )
        .order("nom")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      setFournisseurs(data || []);
      setTotalCount(count || 0);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, appliquerFiltres]);

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/achats")}>
        <ArrowLeft size={15} /> {t("achats.backToChooser")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("fournisseurs.title")}</h1>
          <p className="sb-sub">{t("fournisseurs.subtitleCount", { n: totalCount })}</p>
        </div>
        <button className="sb-btn sb-btn-primary" onClick={() => router.push("/achats/fournisseurs/nouveau")}>
          <Plus size={14} /> {t("fournisseurs.nouveau")}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", margin: "14px 0" }}>
        <ClearableInput
          wrapStyle={{ maxWidth: 280, flex: 1, minWidth: 220 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("fournisseurs.searchPlaceholder")}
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
          {t("fournisseurs.afficherDesactives")}
        </label>
      </div>

      <div className="sb-card">
        {fournisseurs.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("fournisseurs.aucunFournisseur")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("fournisseurs.colNom")}</th>
                <th>{t("fournisseurs.colTelephone")}</th>
                <th>{t("fournisseurs.colPays")}</th>
                <th>{t("fournisseurs.colStatut")}</th>
              </tr>
            </thead>
            <tbody>
              {fournisseurs.map((f) => (
                <tr key={f.id} className="sb-row-clickable" onClick={() => router.push(`/achats/fournisseurs/${f.id}`)}>
                  <td className="sb-nom-tronque" data-label={t("fournisseurs.colNom")}>{f.nom}</td>
                  <td className="sb-mono" style={{ color: "var(--muted)" }} data-label={t("fournisseurs.colTelephone")}>{f.telephone || "—"}</td>
                  <td style={{ color: "var(--muted)" }} data-label={t("fournisseurs.colPays")}>{f.pays || "—"}</td>
                  <td data-label={t("fournisseurs.colStatut")}>
                    {f.actif === false ? (
                      <span className="sb-badge sb-badge-amber">{t("common.badgeDesactive")}</span>
                    ) : (
                      <span className="sb-badge sb-badge-emerald">{t("common.badgeActif")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>
    </div>
  );
}
