"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";

// Crée immédiatement le brouillon (receptions, numéro REC-xxxx attribué
// par le trigger) -- voir supabase-achats-approvisionnement-migration.sql
// -- puis redirige vers son écran d'édition (app/(app)/achats/[id]/page.js),
// seul endroit où les lignes sont ensuite ajoutées. ?article=<id> (bouton
// "Réapprovisionner" d'une fiche article, module actif) pré-remplit une
// première ligne pour cet article, quantité 1 par défaut, au coût d'achat
// actuellement enregistré. ?commande=<id> (bouton "Réceptionner" d'une
// commande fournisseur, voir app/(app)/achats/commandes/[id]/page.js)
// pré-remplit une ligne par ligne de la commande encore à recevoir
// (quantite_commandee - quantite_recue, jamais une ligne déjà
// entièrement reçue), nouveaux articles décrits compris -- chaque ligne
// de réception garde commande_fournisseur_ligne_id, pour que valider_
// reception() (supabase-commandes-fournisseurs-migration.sql) sache
// ensuite reporter la quantité reçue sur la bonne ligne de commande.
// Dans les deux cas l'utilisateur ajuste ensuite librement avant de
// valider.
export default function NouvelleReceptionPage() {
  const { business } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const [erreur, setErreur] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!business?.id || started.current) return;
    started.current = true;
    const articleId = searchParams.get("article");
    const commandeId = searchParams.get("commande");

    async function creer() {
      const { data: commandeFournisseur } = commandeId
        ? await supabase.from("commandes_fournisseurs").select("*, fournisseurs(nom)").eq("id", commandeId).eq("business_id", business.id).maybeSingle()
        : { data: null };

      const { data: reception, error } = await supabase
        .from("receptions")
        .insert({
          business_id: business.id,
          commande_fournisseur_id: commandeFournisseur?.id || null,
          fournisseur: commandeFournisseur?.fournisseurs?.nom || null,
          taux_change_valeur: commandeFournisseur?.taux_change_valeur ?? business.taux_change_valeur,
          taux_change_devise: commandeFournisseur?.taux_change_devise ?? business.taux_change_devise,
        })
        .select()
        .single();
      if (error || !reception) {
        setErreur(error?.message || t("achats.creationError"));
        return;
      }

      if (articleId) {
        const { data: article } = await supabase.from("articles").select("prix_achat").eq("id", articleId).eq("business_id", business.id).maybeSingle();
        if (article) {
          await supabase.from("reception_lignes").insert({
            reception_id: reception.id,
            article_id: articleId,
            quantite: 1,
            cout_unitaire: article.prix_achat,
          });
        }
      }

      if (commandeFournisseur) {
        const { data: lignesCf } = await supabase
          .from("commande_fournisseur_lignes")
          .select("*")
          .eq("commande_fournisseur_id", commandeFournisseur.id)
          .order("created_at", { ascending: true });
        const aReceptionner = (lignesCf || [])
          .map((l) => ({ ...l, restant: l.quantite_commandee - l.quantite_recue }))
          .filter((l) => l.restant > 0);
        if (aReceptionner.length > 0) {
          const { data: lignesInserees } = await supabase.from("reception_lignes").insert(
            aReceptionner.map((l) => ({
              reception_id: reception.id,
              commande_fournisseur_ligne_id: l.id,
              article_id: l.article_id,
              nom_nouvel_article: l.article_id ? null : l.nom_nouvel_article,
              categorie_id: l.categorie_id,
              unite: l.unite,
              image_url: l.image_url,
              quantite: l.restant,
              cout_unitaire: l.cout_unitaire_prevu,
            }))
          ).select();

          // Frais annexes restants à répartir (total des frais de la
          // commande - déjà réparti par une réception précédente, voir
          // commande_fournisseur_frais_restant() dans supabase-commande-
          // fournisseur-frais-migration.sql) : pré-rempli ici, ajustable
          // avant validation, avec la même répartition que d'habitude
          // (groupée au prorata à partir de deux lignes, sinon reportée
          // sur l'unique ligne).
          const { data: restant } = await supabase.rpc("commande_fournisseur_frais_restant", {
            p_commande_fournisseur_id: commandeFournisseur.id,
          });
          if (restant > 0) {
            if ((lignesInserees || []).length >= 2) {
              await supabase.from("receptions").update({ frais_groupes: true, frais_total: restant }).eq("id", reception.id);
            } else if ((lignesInserees || []).length === 1) {
              await supabase.from("reception_lignes").update({ frais_annexes: restant }).eq("id", lignesInserees[0].id);
            }
          }
        }
      }

      router.replace(`/achats/${reception.id}`);
    }
    creer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t change de comportement en même temps que business?.langue, déjà couvert par la dépendance business
  }, [business, router, searchParams]);

  if (erreur) return <p className="sb-sub" style={{ color: "var(--coral)" }}>{erreur}</p>;
  return <p className="sb-sub">{t("common.loading")}</p>;
}
