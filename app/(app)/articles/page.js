"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal, flushSync } from "react-dom";
import { ArrowLeft, Download, FileSpreadsheet, Image as ImageIcon, Plus, RefreshCw, Search, TrendingUp, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale, tronquerMilieuNom } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/constants";
import { exportToExcel, dateFichier } from "@/lib/exportExcel";
import Pagination from "@/components/Pagination";
import ClearableInput from "@/components/ClearableInput";
import PrintPreviewModal from "@/components/PrintPreviewModal";

const FILTRE_TOUTES = "toutes";
const FILTRE_SANS_CATEGORIE = "sans-categorie";

const FILTRE_ACTIFS = "actifs";
const FILTRE_DESACTIVES = "desactives";
const FILTRE_TOUS_STATUTS = "tous";

// Seuil de troncature du nom d'article dans le tableau imprimé/PDF du
// stock — volontairement limité à 5 colonnes (photo, code, article, prix
// de vente, stock), aucune donnée de coût/rentabilité, voir plus bas —
// ce qui laisse à la colonne Article nettement plus de place que l'ancien
// tableau à 7 colonnes (achat/marge/catégorie retirés). Calibré par
// capture d'écran (page.emulateMedia('print')) sur la largeur réellement
// disponible. Le <td> porte aussi un max-width (voir plus bas),
// volontairement plus large que le rendu attendu de cette chaîne : un
// vrai filet de sécurité, jamais une contrainte qui retronquerait en plus
// du JS — un max-width trop serré ferait perdre la fin du nom
// (couleur/variante) à la troncature CSS, qui coupe toujours à la fin et
// jamais au milieu contrairement à tronquerMilieuNom().
const LONGUEUR_NOM_IMPRESSION = 45;

// Même rouge que --coral (thème clair, lib/globals.css) recopié en dur :
// comme le reste des documents imprimés de cette app (voir
// components/Receipt.js), aucune variable CSS ici — un document imprimé
// reste toujours sur fond blanc, indépendant du mode sombre éventuel de
// l'app. Couleur appliquée au texte lui-même (jamais à un fond) pour
// s'imprimer correctement même avec l'option « graphiques d'arrière-plan »
// désactivée dans le navigateur.
const COULEUR_RUPTURE_IMPRESSION = "#c24e37";

export default function ArticlesPage() {
  const { business } = useAuth();
  const router = useRouter();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const [articles, setArticles] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [margeTotaleFiltre, setMargeTotaleFiltre] = useState(0);
  const [page, setPage] = useState(0);
  const [categories, setCategories] = useState([]);
  const [reappros, setReappros] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showCatManager, setShowCatManager] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [catMsg, setCatMsg] = useState("");
  const [filtreCategorie, setFiltreCategorie] = useState(FILTRE_TOUTES);
  const [filtreActif, setFiltreActif] = useState(FILTRE_ACTIFS);
  const [recherche, setRecherche] = useState("");
  const [rechercheDebounced, setRechercheDebounced] = useState("");
  const [enAttenteParArticle, setEnAttenteParArticle] = useState({});
  const [platformLogo, setPlatformLogo] = useState("");
  const [printRows, setPrintRows] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const printRef = useRef(null);

  // Logo Doka pour le pied de page du rapport imprimé — indépendant du
  // logo de boutique, affiché dans l'en-tête (même principe que
  // app/(app)/tresorerie/page.js).
  useEffect(() => {
    supabase
      .from("parametres_globaux")
      .select("logo_url")
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setPlatformLogo(data?.logo_url || ""));
  }, []);

  // Recherche tapée au fil de l'eau, mais requêtée après une courte pause
  // (300 ms) pour ne pas interroger Supabase à chaque frappe — la page
  // revient aussi au début, sinon on pourrait se retrouver sur une page
  // qui n'existe plus pour les nouveaux résultats.
  useEffect(() => {
    const id = setTimeout(() => {
      setRechercheDebounced(recherche.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [recherche]);

  // Filtre catégorie + recherche appliqués côté serveur — partagé entre le
  // chargement paginé, l'agrégat de marge totale et l'export Excel (les
  // trois doivent respecter exactement le même filtre). Mémorisé pour ne
  // changer d'identité que si le filtre ou la recherche changent réellement,
  // afin de rester une dépendance stable des useEffect ci-dessous.
  const appliquerFiltresArticles = useCallback(
    (query) => {
      let q = query;
      if (filtreCategorie === FILTRE_SANS_CATEGORIE) q = q.is("categorie_id", null);
      else if (filtreCategorie !== FILTRE_TOUTES) q = q.eq("categorie_id", filtreCategorie);
      if (filtreActif === FILTRE_ACTIFS) q = q.eq("actif", true);
      else if (filtreActif === FILTRE_DESACTIVES) q = q.eq("actif", false);
      if (rechercheDebounced) {
        // Le terme peut contenir des caractères spéciaux pour la syntaxe
        // .or() de PostgREST (virgule = séparateur de conditions,
        // parenthèses = regroupement) -- retirés plutôt qu'échappés, un
        // code/nom d'article n'en a de toute façon jamais besoin.
        const terme = rechercheDebounced.replace(/[,()]/g, "");
        q = q.or(`nom.ilike.%${terme}%,code.ilike.%${terme}%`);
      }
      return q;
    },
    [filtreCategorie, filtreActif, rechercheDebounced]
  );

  // Données indépendantes de la pagination du stock : catégories (peu
  // nombreuses), historique de réappro (déjà limité à 10) et quantités en
  // attente par article (nécessaires même pour les articles hors de la
  // page affichée si on les recroise ailleurs) — chargées une seule fois
  // par boutique, jamais reparcourues au changement de page/filtre.
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function loadStatique() {
      const [categoriesRes, reapprosRes, enAttenteRes] = await Promise.all([
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
        supabase
          .from("reappros")
          .select("*, articles(nom, unite)")
          .eq("business_id", business.id)
          .order("created_at", { ascending: false })
          .limit(10),
        supabase
          .from("commande_lignes")
          .select("article_id, quantite, commandes!inner(business_id, statut)")
          .eq("commandes.business_id", business.id)
          .eq("commandes.statut", "en_attente"),
      ]);
      if (!active) return;
      setCategories(categoriesRes.data || []);
      setReappros(reapprosRes.data || []);
      const parArticle = {};
      (enAttenteRes.data || []).forEach((l) => {
        parArticle[l.article_id] = (parArticle[l.article_id] || 0) + l.quantite;
      });
      setEnAttenteParArticle(parArticle);
    }
    loadStatique();
    return () => {
      active = false;
    };
  }, [business?.id]);

  // Page courante du stock, filtrée et recherchée côté serveur — seule
  // cette requête charge des lignes d'articles (25 à la fois), jamais la
  // liste complète.
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      const { data, count } = await appliquerFiltresArticles(
        supabase.from("articles").select("*", { count: "exact" }).eq("business_id", business.id)
      )
        .order("nom")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (!active) return;
      const total = count || 0;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      // Une suppression peut vider la dernière page : on se rabat sur la
      // nouvelle dernière page plutôt que d'afficher une page vide.
      if (page > 0 && page >= totalPages) {
        setPage(totalPages - 1);
        return;
      }
      setArticles(data || []);
      setTotalCount(total);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, page, appliquerFiltresArticles]);

  // Marge totale exposée en stock pour le filtre actif — même résultat
  // qu'avant (même formule, prix de vente non défini exclu), désormais
  // calculée côté base par un SUM (articles_marge_totale(), voir
  // supabase-articles-marge-totale-migration.sql) plutôt que de charger
  // toutes les lignes filtrées dans le navigateur pour les additionner
  // ici : un parcours complet de la table articles de la boutique à
  // chaque changement de filtre/recherche, jamais transmis au client.
  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function loadMargeTotale() {
      const { data } = await supabase.rpc("articles_marge_totale", {
        p_business_id: business.id,
        p_categorie_id: filtreCategorie !== FILTRE_TOUTES && filtreCategorie !== FILTRE_SANS_CATEGORIE ? filtreCategorie : null,
        p_sans_categorie: filtreCategorie === FILTRE_SANS_CATEGORIE,
        p_actif: filtreActif === FILTRE_ACTIFS ? true : filtreActif === FILTRE_DESACTIVES ? false : null,
        // Même nettoyage que appliquerFiltresArticles ci-dessus (parenthèses/
        // virgules jamais utiles dans un nom/code d'article) — garde cette
        // somme cohérente avec ce que la liste filtrée affiche réellement.
        p_recherche: rechercheDebounced ? rechercheDebounced.replace(/[,()]/g, "") : null,
      });
      if (!active) return;
      setMargeTotaleFiltre(Number(data) || 0);
    }
    loadMargeTotale();
    return () => {
      active = false;
    };
  }, [business?.id, filtreCategorie, filtreActif, rechercheDebounced]);

  const categorieName = (id) => categories.find((c) => c.id === id)?.nom ?? t("common.sansCategorie");
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const stockTheorique = (article) => article.stock - (enAttenteParArticle[article.id] || 0);

  async function addCategory() {
    const nom = newCat.trim();
    if (!nom) return;
    if (nom.toLowerCase() === t("common.sansCategorie").toLowerCase()) {
      setCatMsg(t("articles.catReservedMsg", { nom: t("common.sansCategorie") }));
      return;
    }
    if (categories.some((c) => c.nom.toLowerCase() === nom.toLowerCase())) {
      setCatMsg(t("articles.catExistsMsg"));
      return;
    }
    const { data, error } = await supabase.from("categories").insert({ business_id: business.id, nom }).select().single();
    if (error) {
      setCatMsg(error.message);
      return;
    }
    setCategories((prev) => [...prev, data].sort((a, b) => a.nom.localeCompare(b.nom)));
    setNewCat("");
    setCatMsg("");
  }

  async function removeCategory(cat) {
    // La page affichée ne contient qu'un sous-ensemble des articles : on ne
    // peut plus se fier au tableau local pour savoir si la catégorie est
    // utilisée ailleurs, d'où cette vérification directement en base.
    const { count } = await supabase
      .from("articles")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("categorie_id", cat.id);
    if (count > 0) {
      setCatMsg(t("articles.catUsedMsg", { nom: cat.nom }));
      return;
    }
    const { error } = await supabase.from("categories").delete().eq("id", cat.id);
    if (error) {
      setCatMsg(error.message);
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    setCatMsg("");
    if (filtreCategorie === cat.id) setFiltreCategorie(FILTRE_TOUTES);
  }

  const filtresCategorie = [
    { key: FILTRE_TOUTES, label: t("common.toutes") },
    { key: FILTRE_SANS_CATEGORIE, label: t("common.sansCategorie") },
    ...categories.map((c) => ({ key: c.id, label: c.nom })),
  ];

  const filtresActif = [
    { key: FILTRE_ACTIFS, label: t("articles.filtreActifs") },
    { key: FILTRE_DESACTIVES, label: t("articles.filtreDesactives") },
    { key: FILTRE_TOUS_STATUTS, label: t("articles.filtreTousStatuts") },
  ];

  // L'export doit couvrir tout le stock filtré, pas seulement la page
  // affichée à l'écran — nouvelle requête dédiée, sans pagination.
  async function exporterExcel() {
    const { data } = await appliquerFiltresArticles(supabase.from("articles").select("*").eq("business_id", business.id)).order("nom");
    const rows = (data || []).map((a) => ({
      [t("articles.colCode")]: a.code,
      [t("articles.colArticle")]: a.nom,
      [t("articles.colCategorie")]: categorieName(a.categorie_id),
      [t("articles.colCoutRevient")]: a.prix_achat + (a.frais_annexes || 0),
      [t("articles.colVente")]: a.prix_vente ?? "",
      [t("articles.colMargeReelle")]: a.prix_vente == null ? "" : a.prix_vente - a.prix_achat - (a.frais_annexes || 0),
      [t("articles.colStock")]: a.stock,
      [t("articles.uniteLabel")]: uniteLabel(a.unite),
      [t("articles.colStatut")]: a.actif === false ? t("common.badgeDesactive") : t("common.badgeActif"),
    }));
    exportToExcel(`stock-${dateFichier()}.xlsx`, "Stock", rows);
  }

  // Même requête dédiée (tout le stock filtré, jamais seulement la page
  // affichée) que exporterExcel ci-dessus — remplit le portail
  // d'impression plus bas, que l'aperçu (components/PrintPreviewModal.js)
  // capture ensuite pour l'afficher puis, au clic sur son bouton, le
  // télécharger en PDF (voir lib/pdfExport.js). Cette requête ne démarre
  // qu'à l'ouverture de l'aperçu (appelée par PrintPreviewModal dès que
  // previewOpen passe à true). flushSync force React à committer
  // printRows de façon synchrone avant de lire printRef.current, plutôt
  // que dans un effect séparé.
  async function getElementImpression() {
    const { data, error } = await appliquerFiltresArticles(
      supabase.from("articles").select("*").eq("business_id", business.id)
    ).order("nom");
    if (error) throw error;
    flushSync(() => setPrintRows(data || []));
    const el = printRef.current;
    el?.classList.add("sb-pdf-export-capture");
    return el;
  }

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const moduleAchatsActif = !!business?.module_achats_actif;

  return (
    <>
    <div className="sb-page-wide">
      {moduleAchatsActif && (
        <button className="sb-back-link" onClick={() => router.push("/stock")}>
          <ArrowLeft size={15} /> {t("stock.backToLanding")}
        </button>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 className="sb-h1">{t("articles.title")}</h1>
          <p className="sb-sub">{t("articles.subtitleCount", { n: totalCount })}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/statistiques" className="sb-btn sb-btn-ghost">
            <TrendingUp size={14} /> {t("articles.voirStatistiques")}
          </Link>
          <button className="sb-btn sb-btn-ghost" onClick={() => setShowCatManager((s) => !s)}>
            {t("articles.categoriesBtn")}
          </button>
          <button className="sb-btn sb-btn-ghost" onClick={exporterExcel}>
            <FileSpreadsheet size={14} /> {t("common.exporterExcel")}
          </button>
          <button className="sb-btn sb-btn-ghost" onClick={() => setPreviewOpen(true)}>
            <Download size={14} /> {t("articles.telechargerPdf")}
          </button>
          {!moduleAchatsActif && (
            <button className="sb-btn sb-btn-primary" onClick={() => router.push("/articles/nouveau")}>
              <Plus size={14} /> {t("articles.newArticle")}
            </button>
          )}
        </div>
      </div>

      {showCatManager && (
        <div className="sb-card" style={{ marginBottom: 16 }}>
          <div className="sb-section-title">{t("articles.catManagerTitle")}</div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" }}>{t("articles.catManagerSub")}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {categories.map((c) => (
              <span key={c.id} className="sb-badge sb-badge-emerald" style={{ padding: "5px 10px", fontSize: 12 }}>
                {c.nom}
                <X size={11} style={{ cursor: "pointer", marginLeft: 4 }} onClick={() => removeCategory(c)} />
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <div className="sb-field" style={{ flex: 1 }}>
              <label>{t("articles.newCategoryLabel")}</label>
              <ClearableInput
                placeholder={t("articles.newCategoryPlaceholder")}
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                clearLabel={t("common.clearField")}
              />
            </div>
            <button className="sb-btn sb-btn-primary" onClick={addCategory}>
              <Plus size={14} /> {t("articles.addBtn")}
            </button>
          </div>
          {catMsg && <p style={{ fontSize: 12, color: "var(--coral)", margin: "8px 2px 0" }}>{catMsg}</p>}
        </div>
      )}

      {/* Ligne 1 : recherche + statut — un menu déroulant plutôt qu'une
          pastille parmi d'autres, pour qu'il ne soit jamais confondu avec
          les catégories (ligne 2, ci-dessous), qui n'ont rien à voir avec
          le statut actif/désactivé d'un article. Chaque <option> porte déjà
          le préfixe « Statut : » (articles.filtreStatutOption) : le menu
          fermé affiche donc toujours « Statut : <valeur choisie> », comme
          demandé, sans élément de mise en page séparé pour ce préfixe. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <ClearableInput
          wrapStyle={{ flex: "1 1 220px", maxWidth: 320 }}
          leftIcon={<Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />}
          placeholder={t("articles.searchPlaceholder")}
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          clearLabel={t("common.clearField")}
        />
        <select
          className={`sb-filtre-statut${filtreActif !== FILTRE_ACTIFS ? " sb-filtre-statut-applique" : ""}`}
          value={filtreActif}
          onChange={(e) => {
            setFiltreActif(e.target.value);
            setPage(0);
          }}
        >
          {filtresActif.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {t("articles.filtreStatutOption", { label: opt.label })}
            </option>
          ))}
        </select>
      </div>

      {/* Ligne 2 : uniquement les catégories, sur une seule ligne qui
          défile horizontalement plutôt que de passer à la ligne
          (sb-toggle-group-scroll) si elles sont trop nombreuses pour la
          largeur de l'écran — utile surtout sur téléphone. */}
      <div className="sb-toggle-group sb-toggle-group-scroll" style={{ marginBottom: 14 }}>
        {filtresCategorie.map((opt) => (
          <button
            key={opt.key}
            className={`sb-toggle-item${filtreCategorie === opt.key ? " active" : ""}`}
            onClick={() => {
              setFiltreCategorie(opt.key);
              setPage(0);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="sb-card" style={{ marginBottom: 20 }}>
        <div className="sb-order-table-wrap">
        <table className="sb-table sb-table-cards">
          <thead>
            <tr>
              <th style={{ width: 48 }}></th>
              <th>{t("articles.colCode")}</th>
              <th>{t("articles.colArticle")}</th>
              <th>{t("articles.colCategorie")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colCoutRevient")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colVente")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colMargeReelle")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colStock")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colStockTheorique")}</th>
              <th>{t("articles.colEtatStock")}</th>
              <th>{t("articles.colStatut")}</th>
            </tr>
          </thead>
          <tbody>
            {articles.map((a) => {
              const prixVenteDefini = a.prix_vente != null;
              const margeReelle = prixVenteDefini ? a.prix_vente - a.prix_achat - (a.frais_annexes || 0) : null;
              const theorique = stockTheorique(a);
              return (
                <tr key={a.id} className="sb-row-clickable" onClick={() => router.push(`/articles/${a.id}`)}>
                  <td data-photo="">
                    {a.image_url ? (
                      <div className="sb-thumb-upload">
                        <img src={a.image_url} alt="" />
                      </div>
                    ) : null}
                  </td>
                  <td className="sb-mono" style={{ color: "var(--muted)" }} data-label={t("articles.colCode")}>{a.code}</td>
                  <td className="sb-nom-tronque" title={a.nom} data-title="">{tronquerMilieuNom(a.nom)}</td>
                  <td className="sb-nom-tronque" style={{ color: "var(--muted)" }} data-label={t("articles.colCategorie")}>{categorieName(a.categorie_id)}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colCoutRevient")}>{fmt(a.prix_achat + (a.frais_annexes || 0))}</td>
                  <td style={{ textAlign: "right" }} data-label={t("articles.colVente")}>
                    {prixVenteDefini ? (
                      <span className="sb-mono">{fmt(a.prix_vente)}</span>
                    ) : (
                      <span className="sb-badge sb-badge-amber">{t("articles.badgePrixVenteADefinir")}</span>
                    )}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right", color: !prixVenteDefini ? undefined : margeReelle >= 0 ? "var(--emerald)" : "var(--coral)" }} data-label={t("articles.colMargeReelle")}>
                    {prixVenteDefini ? fmt(margeReelle) : "—"}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colStock")}>
                    {a.stock} {uniteLabel(a.unite)}
                  </td>
                  <td style={{ textAlign: "right" }} data-label={t("articles.colStockTheorique")}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                      <span className="sb-mono">
                        {theorique} {uniteLabel(a.unite)}
                      </span>
                      {/* Comme dans Nouvelle commande : un stock théorique ≤ 0
                          ne signifie "totalement commandé" que s'il y a
                          réellement des commandes en attente derrière — sinon
                          c'est juste un stock réel à 0 (déjà signalé par le
                          badge "Rupture" de la colonne suivante). */}
                      {theorique <= 0 && (enAttenteParArticle[a.id] || 0) > 0 && (
                        <span className="sb-badge sb-badge-coral">{t("common.badgeTotalementCommande")}</span>
                      )}
                    </div>
                  </td>
                  <td data-label={t("articles.colEtatStock")}>
                    {a.stock === 0 ? (
                      <span className="sb-badge sb-badge-coral">{t("common.badgeRupture")}</span>
                    ) : a.stock <= a.seuil ? (
                      <span className="sb-badge sb-badge-amber">{t("common.badgeFaible")}</span>
                    ) : (
                      <span className="sb-badge sb-badge-emerald">{t("common.badgeOk")}</span>
                    )}
                  </td>
                  <td data-label={t("articles.colStatut")}>
                    {a.actif === false ? (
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
          {articles.map((a) => {
            const prixVenteDefini = a.prix_vente != null;
            const desactive = a.actif === false;
            return (
              <div
                key={a.id}
                className="sb-order-row"
                onClick={() => router.push(`/articles/${a.id}`)}
                style={desactive ? { opacity: 0.55 } : undefined}
              >
                <div className="sb-order-row-left">
                  <div className="sb-article-photo sb-article-photo-md">
                    {a.image_url ? <img src={a.image_url} alt="" /> : <ImageIcon size={16} />}
                  </div>
                  <div className="sb-order-row-text">
                    <span className="sb-order-row-numero" title={a.nom}>{tronquerMilieuNom(a.nom)}</span>
                    <span className="sb-order-row-meta">
                      {a.code}
                      {" · "}
                      {categorieName(a.categorie_id)}
                    </span>
                  </div>
                </div>
                <div className="sb-order-row-right">
                  {prixVenteDefini ? (
                    <span className="sb-order-row-montant">{fmt(a.prix_vente)}</span>
                  ) : (
                    <span className="sb-badge sb-badge-amber" style={{ fontSize: 10.5 }}>{t("articles.badgePrixVenteADefinir")}</span>
                  )}
                  <span
                    className="sb-mono"
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: a.stock === 0 ? "var(--coral)" : a.stock <= a.seuil ? "var(--amber)" : "var(--emerald)",
                    }}
                  >
                    {a.stock} {uniteLabel(a.unite)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} label={t("common.pageSur", { page: page + 1, total: totalPages })} />
      </div>

      <div className="sb-card">
        <div className="sb-section-title">{t("articles.margeReelleTitle")}</div>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" }}>{t("articles.margeReelleSub")}</p>
        <table className="sb-table sb-table-cards">
          <thead>
            <tr>
              <th>{t("articles.colArticle")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colCoutReel")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colMargeUnitaire")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colStock")}</th>
              <th style={{ textAlign: "right" }}>{t("articles.colMargeTotale")}</th>
            </tr>
          </thead>
          <tbody>
            {articles.map((a) => {
              const prixVenteDefini = a.prix_vente != null;
              const coutReel = a.prix_achat + (a.frais_annexes || 0);
              const margeUnitaire = prixVenteDefini ? a.prix_vente - coutReel : null;
              const margeTotale = prixVenteDefini ? margeUnitaire * a.stock : null;
              return (
                <tr key={a.id}>
                  <td className="sb-nom-tronque" title={a.nom} data-label={t("articles.colArticle")}>{tronquerMilieuNom(a.nom)}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colCoutReel")}>{fmt(coutReel)}</td>
                  <td className="sb-mono" style={{ textAlign: "right", color: !prixVenteDefini ? undefined : margeUnitaire >= 0 ? "var(--emerald)" : "var(--coral)" }} data-label={t("articles.colMargeUnitaire")}>
                    {prixVenteDefini ? fmt(margeUnitaire) : "—"}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colStock")}>
                    {a.stock} {uniteLabel(a.unite)}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right", fontWeight: 600 }} data-label={t("articles.colMargeTotale")}>
                    {prixVenteDefini ? fmt(margeTotale) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ fontWeight: 600, borderTop: "1px solid var(--line)" }} data-label="">{t("articles.total")}</td>
              <td style={{ borderTop: "1px solid var(--line)" }} data-label=""></td>
              <td style={{ borderTop: "1px solid var(--line)" }} data-label=""></td>
              <td style={{ borderTop: "1px solid var(--line)" }} data-label=""></td>
              <td className="sb-mono" style={{ textAlign: "right", fontWeight: 700, borderTop: "1px solid var(--line)", color: "var(--accent-text)" }} data-label={t("articles.total")}>
                {fmt(margeTotaleFiltre)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {reappros.length > 0 && (
        <div className="sb-card" style={{ marginTop: 20 }}>
          <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <RefreshCw size={15} color="var(--accent-text)" /> {t("articles.historiqueReappro")}
          </div>
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("articles.colArticle")}</th>
                <th style={{ textAlign: "right" }}>{t("articles.colQuantiteAjoutee")}</th>
                <th style={{ textAlign: "right" }}>{t("articles.colCoutLot")}</th>
                <th style={{ textAlign: "right" }}>{t("articles.colCoutMoyenObtenu")}</th>
              </tr>
            </thead>
            <tbody>
              {reappros.map((r) => (
                <tr key={r.id}>
                  <td data-label={t("dashboard.colDate")}>{new Date(r.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td className="sb-nom-tronque" title={r.articles?.nom ?? ""} data-label={t("articles.colArticle")}>
                    {r.articles?.nom ? tronquerMilieuNom(r.articles.nom) : "—"}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colQuantiteAjoutee")}>
                    +{r.quantite} {uniteLabel(r.articles?.unite)}
                  </td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colCoutLot")}>{fmt(r.prix_achat + (r.frais_annexes || 0))}</td>
                  <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("articles.colCoutMoyenObtenu")}>{r.prix_achat_moyen != null ? fmt(r.prix_achat_moyen + (r.frais_annexes_moyen || 0)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>

    <PrintPreviewModal
      open={previewOpen}
      onClose={() => setPreviewOpen(false)}
      title={t("articles.rapportTitle")}
      nomFichier={`stock-${dateFichier()}.pdf`}
      getElement={getElementImpression}
      onCaptured={() => printRef.current?.classList.remove("sb-pdf-export-capture")}
      labelFermer={t("common.apercuFermer")}
      labelTelecharger={t("articles.telechargerPdf")}
      labelTelechargement={t("common.apercuTelechargement")}
      labelGeneration={t("articles.generationPdf")}
      labelErreur={(err) => t("articles.impressionError", { message: err.message })}
      labelPage={(p, total) => t("common.pageSur", { page: p, total })}
    />

    {/* Mise en page dédiée à l'impression — pleine page A4, invisible à
        l'écran. Rendue via un portail directement dans <body> (même
        principe que components/Receipt.js et app/(app)/tresorerie/page.js)
        pour ne dépendre d'aucune structure de page parente. printRows
        (tout le stock filtré, jamais seulement la page affichée — voir
        getElementImpression ci-dessus) reste null tant qu'aucun aperçu n'a
        été ouvert, pour ne jamais afficher un ancien résultat périmé. */}
    {typeof document !== "undefined" &&
      printRows !== null &&
      createPortal(
        <div className="sb-stock-print" ref={printRef}>
          <div className="sb-stock-print-header">
            <div className="sb-stock-print-brand">
              {business?.logo_url ? (
                <img src={business.logo_url} alt={business?.name || "Logo"} />
              ) : (
                <div className="sb-stock-print-logo-fallback">{(business?.name || "Doka").slice(0, 2).toUpperCase()}</div>
              )}
              <span className="sb-stock-print-brand-name">{business?.name || t("common.defaultBusinessName")}</span>
            </div>
            <div className="sb-stock-print-title">
              <h1>{t("articles.rapportTitle")}</h1>
              <p>{new Date().toLocaleDateString(dateLocale(business?.langue))}</p>
            </div>
          </div>

          <div className="sb-stock-print-totals">
            <div>
              <div className="label">{t("articles.subtitleCount", { n: printRows.length })}</div>
            </div>
          </div>

          {/* Volontairement limité à 5 colonnes, aucune donnée de coût ni
              de rentabilité (ni prix d'achat, ni frais annexes, ni marge,
              ni catégorie, ni stock théorique, ni seuil d'alerte, ni
              unité) — uniquement de quoi reconnaître un article et
              connaître ce qu'il en reste en stock réel. L'export Excel
              (exporterExcel ci-dessus), lui, garde toutes les colonnes :
              c'est un fichier de travail, pas ce document. */}
          <table className="sb-stock-print-table">
            <thead>
              <tr>
                <th className="sb-stock-print-table-photo"></th>
                <th>{t("articles.colCode")}</th>
                <th>{t("articles.colArticle")}</th>
                <th style={{ textAlign: "right" }}>{t("articles.colVente")}</th>
                <th style={{ textAlign: "right" }}>{t("articles.colStock")}</th>
              </tr>
            </thead>
            <tbody>
              {printRows.map((a) => {
                const enRupture = a.stock <= 0;
                return (
                  <tr key={a.id} className="sb-pdf-no-split">
                    <td className="sb-stock-print-table-photo">
                      {a.image_url ? (
                        <img src={a.image_url} alt="" />
                      ) : (
                        <div className="sb-stock-print-table-photo-fallback">
                          <ImageIcon size={14} />
                        </div>
                      )}
                    </td>
                    <td className="sb-stock-print-table-code">{a.code}</td>
                    <td className="sb-nom-tronque" style={{ maxWidth: 360 }}>{tronquerMilieuNom(a.nom, LONGUEUR_NOM_IMPRESSION)}</td>
                    <td style={{ textAlign: "right" }}>{a.prix_vente != null ? fmt(a.prix_vente) : t("articles.prixVenteADefinirPrint")}</td>
                    <td style={{ textAlign: "right", color: enRupture ? COULEUR_RUPTURE_IMPRESSION : undefined }}>{a.stock}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="sb-stock-print-footer">
            {platformLogo && <img src={platformLogo} alt="" />}
            {t("common.poweredBy")}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
