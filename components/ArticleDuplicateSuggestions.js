"use client";

import { useMemo } from "react";
import { Image as ImageIcon } from "lucide-react";
import { tronquerMilieuNom } from "@/lib/format";
import { motsNormalises, nomsIdentiquesApresNormalisation, rechercherArticlesParMotsCles } from "@/lib/articleMatch";

// Composant partagé entre la commande fournisseur
// (app/(app)/achats/commandes/[id]/page.js) et la création d'un nouvel
// article dans une réception (app/(app)/achats/[id]/page.js) : pendant la
// saisie du nom d'un nouvel article, affiche sous le champ les articles
// existants dont le nom (après normalisation, voir lib/articleMatch.js)
// contient tous les mots saisis, ainsi que les noms de nouveaux articles
// déjà utilisés sur une autre ligne du même document. Un clic sur une
// suggestion d'article existant appelle onSelect(article) — c'est à
// l'appelant de transformer sa ligne en "article existant" avec cet
// article, en conservant quantité/coût déjà saisis.
export default function ArticleDuplicateSuggestions({ query, articles, autresNoms, onSelect, t }) {
  const suggestions = useMemo(() => {
    if (motsNormalises(query).length === 0) return [];
    return rechercherArticlesParMotsCles(query, articles).slice(0, 8);
  }, [query, articles]);

  const doublonLocal = useMemo(
    () => (autresNoms || []).some((n) => nomsIdentiquesApresNormalisation(n, query)),
    [autresNoms, query]
  );

  if ((query || "").trim().length < 2) return null;
  if (suggestions.length === 0 && !doublonLocal) return null;

  return (
    <div className="sb-card" style={{ padding: 8, marginTop: 4, background: "var(--bg)" }}>
      {doublonLocal && (
        <p style={{ fontSize: 11.5, color: "var(--amber)", margin: "2px 4px 6px" }}>{t("achats.doublonMemeDocument")}</p>
      )}
      {suggestions.map((a) => {
        const desactive = a.actif === false;
        return (
          <button
            key={a.id}
            type="button"
            disabled={desactive}
            onClick={() => !desactive && onSelect(a)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              width: "100%",
              padding: "6px 6px",
              background: "none",
              border: "none",
              borderRadius: 8,
              cursor: desactive ? "default" : "pointer",
              opacity: desactive ? 0.6 : 1,
              textAlign: "left",
            }}
          >
            <span className="sb-search-select-thumb">
              {a.image_url ? <img src={a.image_url} alt="" /> : <ImageIcon size={14} />}
            </span>
            <span style={{ flex: 1, fontSize: 13 }}>
              {tronquerMilieuNom(a.nom)}
              {desactive && <span className="sb-badge sb-badge-amber" style={{ marginLeft: 6, fontSize: 10 }}>{t("common.badgeDesactive")}</span>}
            </span>
            <span className="sb-mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>{a.code}</span>
            <span className="sb-mono" style={{ fontSize: 11.5, color: "var(--muted)", minWidth: 36, textAlign: "right" }}>{a.stock}</span>
          </button>
        );
      })}
      {suggestions.some((a) => a.actif === false) && (
        <p style={{ fontSize: 11, color: "var(--muted)", margin: "6px 4px 2px" }}>{t("achats.suggestionArticleDesactiveHint")}</p>
      )}
    </div>
  );
}
