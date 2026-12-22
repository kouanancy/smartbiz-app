"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Undo2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import Pagination from "@/components/Pagination";

const PERIODE_JOURS = { semaine: 7, mois: 30, trimestre: 90, semestre: 180, annee: 365 };
const PERIODES = ["tous", "semaine", "mois", "trimestre", "semestre", "annee"];
const CATEGORIES = ["campagne_marketing", "cadeaux_hors_stock", "abonnements_souscriptions", "emballage", "transport", "autre"];

// Section "Dépenses" de la Caisse (lien depuis components/
// CaisseSection.js) — toutes les sorties enregistrées par enregistrer_
// depense() (supabase-caisse-depenses-migration.sql), distinctes des
// achats de stock. Chaque dépense annulée garde sa ligne d'origine
// (sens='sortie') dans cette liste, avec un badge, plutôt que d'être
// masquée : l'annulation elle-même (sens='annulation') n'apparaît pas
// ici en tant que ligne séparée (elle est déjà visible dans le journal
// de caisse, filtre "Dépenses") pour ne pas doubler chaque dépense
// annulée dans cette liste.
export default function DepensesPage() {
  const router = useRouter();
  const { business } = useAuth();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);

  const [periode, setPeriode] = useState("mois");
  const [categorie, setCategorie] = useState("toutes");
  const [page, setPage] = useState(0);
  const [lignes, setLignes] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [annulees, setAnnulees] = useState(() => new Set());
  const [totauxCategorie, setTotauxCategorie] = useState({});
  const [depensesNettesMarge, setDepensesNettesMarge] = useState(0);
  const [margeReelle, setMargeReelle] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/tresorerie");
  }, [business, router]);

  function depuisPeriode() {
    if (periode === "tous") return null;
    return new Date(Date.now() - PERIODE_JOURS[periode] * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- un changement de filtre doit revenir à la première page, jamais pendant le rendu lui-même
    setPage(0);
  }, [periode, categorie]);

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function charger() {
      setLoading(true);
      const depuis = depuisPeriode();

      let qListe = supabase.from("caisse_depenses").select("*", { count: "exact" }).eq("business_id", business.id).eq("sens", "sortie");
      if (depuis) qListe = qListe.gte("date_depense", depuis);
      if (categorie !== "toutes") qListe = qListe.eq("categorie", categorie);
      qListe = qListe.order("date_depense", { ascending: false }).order("created_at", { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      let qToutes = supabase.from("caisse_depenses").select("montant, categorie, sens, source, depense_annulee_id").eq("business_id", business.id);
      if (depuis) qToutes = qToutes.gte("date_depense", depuis);

      let qMarge = supabase.from("commandes").select("marge, remise_montant").eq("business_id", business.id).eq("statut", "livree");
      if (depuis) qMarge = qMarge.gte("created_at", depuis);

      const [{ data: liste, count }, { data: toutes }, { data: commandes }] = await Promise.all([qListe, qToutes, qMarge]);
      if (!active) return;

      setLignes(liste || []);
      setTotalCount(count || 0);
      setAnnulees(new Set((toutes || []).filter((d) => d.sens === "annulation").map((d) => d.depense_annulee_id)));

      const totaux = {};
      let netMarge = 0;
      (toutes || []).forEach((d) => {
        const signe = d.sens === "sortie" ? 1 : -1;
        totaux[d.categorie] = (totaux[d.categorie] || 0) + signe * d.montant;
        if (d.source === "marge_reelle") netMarge += signe * d.montant;
      });
      setTotauxCategorie(totaux);
      setDepensesNettesMarge(netMarge);
      setMargeReelle((commandes || []).reduce((s, c) => s + (c.marge - (c.remise_montant || 0)), 0));
      setLoading(false);
    }
    charger();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- depuisPeriode() ferme sur periode, redéfinie à chaque rendu mais toujours équivalente
  }, [business?.id, periode, categorie, page]);

  const margeApresDepenses = margeReelle - depensesNettesMarge;

  return (
    <div className="sb-page-wide">
      <button className="sb-btn sb-btn-ghost" style={{ marginBottom: 14 }} onClick={() => router.push("/tresorerie")}>
        <ArrowLeft size={14} /> {t("common.retour")}
      </button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="sb-h1">{t("depenses.title")}</h1>
          <p className="sb-sub">{t("depenses.subtitle")}</p>
        </div>
        <button className="sb-btn sb-btn-primary" onClick={() => router.push("/tresorerie/caisse/depense/nouvelle")}>
          <Plus size={14} /> {t("depenses.nouvelle")}
        </button>
      </div>

      <div className="sb-card" style={{ marginTop: 16, marginBottom: 16, display: "flex", gap: 14, flexWrap: "wrap" }}>
        <div className="sb-toggle-group">
          {PERIODES.map((key) => (
            <button key={key} className={`sb-toggle-item${periode === key ? " active" : ""}`} onClick={() => setPeriode(key)}>
              {t(`caisse.periode.${key}`)}
            </button>
          ))}
        </div>
        <select className="sb-input" style={{ width: "auto" }} value={categorie} onChange={(e) => setCategorie(e.target.value)}>
          <option value="toutes">{t("depenses.toutesCategories")}</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{t(`depenses.categorie.${c}`)}</option>
          ))}
        </select>
      </div>

      <div className="sb-grid-stats" style={{ marginBottom: 16 }}>
        <div className="sb-card">
          <div className="sb-stat-label">{t("depenses.margeReelleLabel")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20, color: "var(--emerald)" }}>{fmt(margeReelle)}</div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("depenses.depensesSurMargeLabel")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20, color: "var(--coral)" }}>{fmt(depensesNettesMarge)}</div>
        </div>
        <div className="sb-card">
          <div className="sb-stat-label">{t("depenses.margeApresDepensesLabel")}</div>
          <div className="sb-stat-value" style={{ fontSize: 20 }}>{fmt(margeApresDepenses)}</div>
        </div>
      </div>

      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("depenses.totalParCategorieTitle")}</div>
        <table className="sb-table sb-table-cards">
          <thead>
            <tr>
              <th>{t("depenses.colCategorie")}</th>
              <th style={{ textAlign: "right" }}>{t("depenses.colTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {CATEGORIES.filter((c) => totauxCategorie[c]).map((c) => (
              <tr key={c}>
                <td data-label={t("depenses.colCategorie")}>{t(`depenses.categorie.${c}`)}</td>
                <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("depenses.colTotal")}>{fmt(totauxCategorie[c])}</td>
              </tr>
            ))}
            {CATEGORIES.every((c) => !totauxCategorie[c]) && (
              <tr>
                <td colSpan={2} style={{ color: "var(--muted)", fontSize: 13 }}>{t("depenses.aucuneDepense")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="sb-card">
        {loading ? (
          <p className="sb-sub">{t("common.loading")}</p>
        ) : lignes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("depenses.aucuneDepense")}</p>
        ) : (
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("depenses.colDate")}</th>
                <th>{t("depenses.colCategorie")}</th>
                <th>{t("depenses.colLibelle")}</th>
                <th>{t("depenses.colSource")}</th>
                <th style={{ textAlign: "right" }}>{t("depenses.colMontant")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((d) => (
                <tr key={d.id}>
                  <td className="sb-mono" data-label={t("depenses.colDate")}>{new Date(d.date_depense).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td data-label={t("depenses.colCategorie")}>{t(`depenses.categorie.${d.categorie}`)}</td>
                  <td className="sb-nom-tronque" title={d.libelle} data-label={t("depenses.colLibelle")}>
                    {d.libelle}
                    {annulees.has(d.id) && <span className="sb-badge sb-badge-coral" style={{ marginLeft: 6, fontSize: 10 }}>{t("depenses.annuleeBadge")}</span>}
                  </td>
                  <td data-label={t("depenses.colSource")}>{d.source === "marge_reelle" ? t("depenses.sourceMarge") : t("depenses.sourceFonds")}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("depenses.colMontant")}>{fmt(d.montant)}</td>
                  <td data-label="">
                    {!annulees.has(d.id) && (
                      <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => router.push(`/tresorerie/caisse/depenses/${d.id}/annuler`)}>
                        <Undo2 size={12} /> {t("depenses.annuler")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination page={page} totalPages={Math.ceil(totalCount / PAGE_SIZE)} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: Math.max(1, Math.ceil(totalCount / PAGE_SIZE)) })} />
      </div>
    </div>
  );
}
