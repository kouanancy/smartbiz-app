-- ============================================================
-- MARGE TOTALE DU STOCK FILTRÉ — calculée côté base plutôt que côté
-- navigateur. À exécuter une fois dans l'éditeur SQL Supabase.
-- ============================================================

-- Avant cette migration, app/(app)/articles/page.js chargeait TOUTES les
-- lignes filtrées (prix_vente, prix_achat, frais_annexes, stock — sans
-- pagination) rien que pour recalculer cette somme dans le navigateur à
-- chaque changement de filtre/recherche — un parcours complet de la table
-- articles de la boutique, répété à chaque frappe (après le délai de
-- recherche). Même résultat, même formule, calculée ici une seule fois
-- par PostgreSQL (SUM), sans jamais transférer les lignes elles-mêmes.
-- SECURITY INVOKER (pas DEFINER) : les policies RLS d'articles
-- s'appliquent normalement à l'appelant, p_business_id n'est qu'un filtre
-- supplémentaire, jamais un contournement du RLS.
create or replace function articles_marge_totale(
  p_business_id uuid,
  p_categorie_id uuid default null,
  p_sans_categorie boolean default false,
  p_actif boolean default null,
  p_recherche text default null
)
returns numeric
language sql
security invoker
set search_path = public
stable
as $$
  select coalesce(sum((prix_vente - prix_achat - coalesce(frais_annexes, 0)) * stock), 0)
  from articles
  where business_id = p_business_id
    and prix_vente is not null
    and (p_categorie_id is null or categorie_id = p_categorie_id)
    and (not p_sans_categorie or categorie_id is null)
    and (p_actif is null or actif = p_actif)
    and (
      p_recherche is null or p_recherche = ''
      or nom ilike '%' || p_recherche || '%'
      or code ilike '%' || p_recherche || '%'
    );
$$;

grant execute on function articles_marge_totale(uuid, uuid, boolean, boolean, text) to authenticated;
