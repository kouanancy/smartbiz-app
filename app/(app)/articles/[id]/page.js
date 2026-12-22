"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Globe, Image as ImageIcon, PackageX, Pencil, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, dateLocale } from "@/lib/format";
import { t as tBase } from "@/lib/i18n";
import ConfirmDialog from "@/components/ConfirmDialog";

// Une paire label/valeur de la fiche article — voir aussi
// app/(app)/articles/page.js (même structure, avant son déplacement ici).
function DetailField({ label, value, valueColor }) {
  return (
    <div>
      <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>{label}</div>
      <div className="sb-mono" style={{ fontSize: 14, fontWeight: 600, color: valueColor || "var(--ink)" }}>
        {value}
      </div>
    </div>
  );
}

export default function ArticleDetailPage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);

  const [article, setArticle] = useState(undefined);
  const [categories, setCategories] = useState([]);
  const [enAttente, setEnAttente] = useState(0);
  const [reappros, setReappros] = useState([]);

  const [dejaUtilise, setDejaUtilise] = useState(false);
  const [confirmDesactiverOpen, setConfirmDesactiverOpen] = useState(false);

  async function chargerArticle() {
    const { data } = await supabase.from("articles").select("*").eq("id", params.id).eq("business_id", business.id).maybeSingle();
    setArticle(data || null);
  }

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [, categoriesRes, enAttenteRes, reapprosRes, utiliseRes] = await Promise.all([
        chargerArticle(),
        supabase.from("categories").select("*").eq("business_id", business.id).order("nom"),
        supabase
          .from("commande_lignes")
          .select("quantite, commandes!inner(business_id, statut)")
          .eq("article_id", params.id)
          .eq("commandes.business_id", business.id)
          .eq("commandes.statut", "en_attente"),
        supabase
          .from("reappros")
          .select("*")
          .eq("article_id", params.id)
          .eq("business_id", business.id)
          .order("created_at", { ascending: false })
          .limit(10),
        // Détermine si Supprimer (jamais utilisé, la contrainte de clé
        // étrangère sur commande_lignes ne bloquera donc rien) ou
        // Désactiver (déjà présent dans au moins une commande, peu
        // importe son statut) doit s'afficher — même principe que
        // stats.count sur app/(app)/clients/[id]/page.js.
        supabase.from("commande_lignes").select("id", { count: "exact", head: true }).eq("article_id", params.id),
      ]);
      if (!active) return;
      setCategories(categoriesRes.data || []);
      setEnAttente((enAttenteRes.data || []).reduce((s, l) => s + l.quantite, 0));
      setReappros(reapprosRes.data || []);
      setDejaUtilise((utiliseRes.count || 0) > 0);
    }
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargerArticle ferme sur business/params.id, redéfinie à chaque rendu mais toujours équivalente pour ces mêmes valeurs
  }, [business?.id, params.id]);

  const categorieName = (id) => categories.find((c) => c.id === id)?.nom ?? t("common.sansCategorie");
  const moduleAchatsActif = !!business?.module_achats_actif;

  // Refusée (message clair, détail des commandes concernées via
  // desactiver_article(), SECURITY DEFINER -- voir supabase-articles-
  // actif-migration.sql) si l'article figure dans une commande en
  // attente de livraison. Aucune vérification nécessaire pour réactiver
  // -- un simple update, comme app/(app)/clients/[id]/page.js.
  async function desactiverArticle() {
    const { error } = await supabase.rpc("desactiver_article", { p_article_id: article.id }).single();
    if (error) {
      setConfirmDesactiverOpen(false);
      window.alert(error.message);
      return;
    }
    setConfirmDesactiverOpen(false);
    await chargerArticle();
  }

  async function reactiverArticle() {
    const { error } = await supabase.from("articles").update({ actif: true }).eq("id", article.id);
    if (error) {
      window.alert(t("articles.reactiverError", { message: error.message }));
      return;
    }
    await chargerArticle();
  }

  // Interrupteur de la fiche, indépendant du formulaire « Modifier » --
  // même principe que désactiver/réactiver juste au-dessus : un simple
  // update direct, pas besoin de passer par le formulaire d'édition pour
  // une bascule aussi ponctuelle. Déclenche côté base l'envoi de
  // l'article au site (trg_boutique_en_ligne_article_update, voir
  // supabase-boutique-en-ligne-migration.sql), y compris quand il vient
  // de cesser d'être proposé (pour que le site le retire de la vitrine).
  async function toggleProposeEnLigne(checked) {
    const { error } = await supabase.from("articles").update({ propose_en_ligne: checked }).eq("id", article.id);
    if (error) {
      window.alert(t("articles.proposeEnLigneError", { message: error.message }));
      return;
    }
    await chargerArticle();
  }

  async function supprimerArticle() {
    const confirmed = window.confirm(t("articles.confirmDelete", { nom: article.nom }));
    if (!confirmed) return;
    const { error } = await supabase.from("articles").delete().eq("id", article.id);
    if (error) {
      if (error.code === "23503") {
        window.alert(t("articles.deleteLinkedError", { nom: article.nom }));
      } else {
        window.alert(t("articles.deleteGenericError", { message: error.message }));
      }
      return;
    }
    router.push("/articles");
  }

  if (article === undefined) return <p className="sb-sub">{t("common.loading")}</p>;

  if (article === null) {
    return (
      <div>
        <button className="sb-back-link" onClick={() => router.push("/articles")}>
          <ArrowLeft size={15} /> {t("articles.detailBackToList")}
        </button>
        <p className="sb-sub">{t("articles.detailNotFound")}</p>
      </div>
    );
  }

  const prixVenteDefini = article.prix_vente != null;
  const margeReelle = prixVenteDefini ? article.prix_vente - article.prix_achat - (article.frais_annexes || 0) : null;
  const theorique = article.stock - enAttente;
  const desactive = article.actif === false;

  return (
    <div className="sb-page-wide">
      <button className="sb-back-link" onClick={() => router.push("/articles")}>
        <ArrowLeft size={15} /> {t("articles.detailBackToList")}
      </button>

      <div className="sb-split">
      <div className="sb-card sb-split-col-1" style={{ marginTop: 14 }}>
        {article.image_url ? (
          <div style={{ width: "100%", maxWidth: 220, aspectRatio: "1", borderRadius: 12, overflow: "hidden", marginBottom: 14, background: "var(--paper)" }}>
            <img src={article.image_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        ) : (
          <div
            style={{
              width: "100%",
              maxWidth: 220,
              aspectRatio: "1",
              borderRadius: 12,
              marginBottom: 14,
              background: "var(--paper)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-faint)",
            }}
          >
            <ImageIcon size={40} />
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, margin: "0 0 2px" }}>
          <div className="sb-section-title" style={{ fontSize: 18, margin: 0 }}>
            {article.nom}
          </div>
          {desactive && <span className="sb-badge sb-badge-amber">{t("common.badgeDesactive")}</span>}
        </div>
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 16px" }}>{categorieName(article.categorie_id)}</p>

        <div className="sb-detail-field-grid" style={{ marginBottom: 12 }}>
          <DetailField label={t("articles.colCode")} value={article.code} />
          <DetailField label={t("articles.colCoutRevient")} value={fmt(article.prix_achat + (article.frais_annexes || 0))} />
          {prixVenteDefini ? (
            <DetailField label={t("articles.colVente")} value={fmt(article.prix_vente)} />
          ) : (
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-faint)", marginBottom: 4 }}>
                {t("articles.colVente")}
              </div>
              <span className="sb-badge sb-badge-amber">{t("articles.badgePrixVenteADefinir")}</span>
            </div>
          )}
          <DetailField
            label={t("articles.colMargeReelle")}
            value={prixVenteDefini ? fmt(margeReelle) : "—"}
            valueColor={!prixVenteDefini ? undefined : margeReelle >= 0 ? "var(--emerald)" : "var(--coral)"}
          />
          <DetailField label={t("articles.colStock")} value={`${article.stock} ${uniteLabel(article.unite)}`} />
          <DetailField label={t("articles.colStockTheorique")} value={`${theorique} ${uniteLabel(article.unite)}`} />
          <DetailField label={t("articles.seuilLabel")} value={`${article.seuil} ${uniteLabel(article.unite)}`} />
          <DetailField label={t("articles.uniteLabel")} value={uniteLabel(article.unite)} />
        </div>

        {theorique <= 0 && enAttente > 0 && (
          <span className="sb-badge sb-badge-coral">{t("common.badgeTotalementCommande")}</span>
        )}
        {article.stock === 0 ? (
          <span className="sb-badge sb-badge-coral" style={{ marginLeft: 6 }}>{t("common.badgeRupture")}</span>
        ) : article.stock <= article.seuil ? (
          <span className="sb-badge sb-badge-amber" style={{ marginLeft: 6 }}>{t("common.badgeFaible")}</span>
        ) : (
          <span className="sb-badge sb-badge-emerald" style={{ marginLeft: 6 }}>{t("common.badgeOk")}</span>
        )}
      </div>

      <aside className="sb-split-aside">
      <div className="sb-detail-actions">
        <button className="sb-btn sb-btn-primary" onClick={() => router.push(`/articles/${article.id}/modifier`)}>
          <Pencil size={15} /> {t("articles.modifier")}
        </button>
        <button
          className="sb-btn sb-btn-ghost"
          onClick={() => router.push(moduleAchatsActif ? `/achats/nouvelle?article=${article.id}` : `/articles/${article.id}/reapprovisionner`)}
        >
          <RefreshCw size={15} /> {t("articles.reappro")}
        </button>
        {desactive ? (
          <button className="sb-btn sb-btn-ghost" onClick={reactiverArticle}>
            <RotateCcw size={15} /> {t("articles.reactiver")}
          </button>
        ) : dejaUtilise ? (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={() => setConfirmDesactiverOpen(true)}>
            <PackageX size={15} /> {t("articles.desactiver")}
          </button>
        ) : (
          <button className="sb-btn sb-btn-ghost sb-detail-actions-destructive" onClick={supprimerArticle}>
            <Trash2 size={15} /> {t("articles.supprimer")}
          </button>
        )}
      </div>
      </aside>

      {business?.module_boutique_en_ligne_actif && (
        <div className="sb-card sb-split-col-1" style={{ marginTop: 16 }}>
          <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <Globe size={14} color="var(--accent-text)" /> {t("articles.boutiqueEnLigneTitle")}
            <span className="sb-badge sb-badge-amber" style={{ fontSize: 10.5, marginLeft: "auto" }}>{t("common.badgeTest")}</span>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, margin: "10px 0 6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={article.propose_en_ligne !== false}
              onChange={(e) => toggleProposeEnLigne(e.target.checked)}
            />
            {t("articles.proposeEnLigneLabel")}
          </label>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: 0 }}>{t("articles.boutiqueEnLigneInfo")}</p>
        </div>
      )}

      {reappros.length > 0 && (
        <div className="sb-card sb-split-col-1" style={{ marginTop: 16 }}>
          <div className="sb-section-title" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <RefreshCw size={14} color="var(--accent-text)" /> {t("articles.historiqueReappro")}
          </div>
          <table className="sb-table sb-table-cards">
            <thead>
              <tr>
                <th>{t("dashboard.colDate")}</th>
                <th>{t("articles.colQuantiteAjoutee")}</th>
                <th>{t("articles.colCoutLot")}</th>
                <th>{t("articles.colCoutMoyenObtenu")}</th>
              </tr>
            </thead>
            <tbody>
              {reappros.map((r) => (
                <tr key={r.id}>
                  <td data-label={t("dashboard.colDate")}>{new Date(r.created_at).toLocaleDateString(dateLocale(business?.langue))}</td>
                  <td className="sb-mono" data-label={t("articles.colQuantiteAjoutee")}>
                    +{r.quantite} {uniteLabel(article.unite)}
                  </td>
                  <td className="sb-mono" data-label={t("articles.colCoutLot")}>{fmt(r.prix_achat + (r.frais_annexes || 0))}</td>
                  <td className="sb-mono" data-label={t("articles.colCoutMoyenObtenu")}>{r.prix_achat_moyen != null ? fmt(r.prix_achat_moyen + (r.frais_annexes_moyen || 0)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>

      <ConfirmDialog
        open={confirmDesactiverOpen}
        title={t("articles.confirmDesactiverTitle")}
        message={
          article.stock > 0
            ? t("articles.confirmDesactiverStockMessage", { nom: article.nom, stock: article.stock, unite: uniteLabel(article.unite) })
            : t("articles.confirmDesactiverMessage", { nom: article.nom })
        }
        confirmLabel={t("articles.desactiver")}
        cancelLabel={t("common.confirmLogoutCancel")}
        onConfirm={desactiverArticle}
        onCancel={() => setConfirmDesactiverOpen(false)}
      />
    </div>
  );
}
