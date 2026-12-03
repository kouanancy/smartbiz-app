-- ============================================================
-- ACOMPTES — plafond sur le total des articles uniquement
-- À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-acomptes-paye-totalite-migration.sql. Rejouable sans risque
-- (create or replace function, drop trigger if exists avant chaque
-- create).
-- ============================================================

-- ------------------------------------------------------------
-- 0. DIAGNOSTIC (lecture seule, à exécuter séparément AVANT ou APRÈS la
-- migration ci-dessous — n'importe quand, elle ne modifie rien) : une
-- commande dont les acomptes 'verse' dépassent déjà son total d'articles
-- (commandes.ca) est le signe que le bug corrigé par cette migration
-- (reste à payer calculé jusqu'ici sur articles + frais de livraison,
-- côté app — voir app/(app)/commandes/[id]/page.js avant correction) a
-- déjà laissé passer un acompte qui couvrait en réalité une partie des
-- frais de livraison. Le trigger posé par cette migration empêche tout
-- NOUVEAU cas, mais n'écrit jamais rétroactivement sur l'historique :
-- cette requête sert uniquement à le repérer, pas à le corriger. Si elle
-- renvoie des lignes, ne pas les modifier directement — les signaler
-- pour qu'une correction dédiée soit écrite et validée au cas par cas
-- (l'excédent ne représente pas forcément la même chose selon que la
-- commande est encore en attente, déjà livrée ou déjà annulée).
--
-- select
--   c.id as commande_id,
--   c.numero,
--   c.statut,
--   c.ca as total_articles,
--   c.livraison_frais,
--   sum(a.montant) as total_acomptes_verses,
--   sum(a.montant) - c.ca as exces_sur_articles
-- from commandes c
-- join commande_acomptes a on a.commande_id = c.id and a.statut = 'verse'
-- group by c.id, c.numero, c.statut, c.ca, c.livraison_frais
-- having sum(a.montant) > c.ca
-- order by exces_sur_articles desc;
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 1. PLAFOND — un acompte ne porte jamais sur les frais de livraison,
-- toujours dus à la livraison, jamais avançables (voir README.md,
-- section Acomptes). Renfort côté base du contrôle déjà posé côté client
-- (app/(app)/nouvelle/page.js, app/(app)/commandes/[id]/page.js) : le
-- cumul des acomptes 'verse' d'une commande ne peut jamais dépasser son
-- total d'articles (commandes.ca), même via un appel direct à l'API REST
-- qui contournerait ces écrans. Un acompte 'rembourse' (mis à jour depuis
-- 'verse', ou par rembourser_acomptes_a_annulation() — supabase-commande-
-- acomptes-migration.sql) ne redéclenche jamais cette vérification :
-- seule une nouvelle insertion au statut 'verse' est concernée, même
-- principe que verifier_stock_theorique_acompte() juste à côté.
-- ------------------------------------------------------------
create or replace function verifier_plafond_acompte_articles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ca numeric;
  v_deja_verse numeric;
begin
  if new.statut <> 'verse' then
    return new;
  end if;

  select ca into v_ca from commandes where id = new.commande_id;
  if v_ca is null then
    raise exception 'Commande introuvable pour cet acompte';
  end if;

  select coalesce(sum(montant), 0) into v_deja_verse
    from commande_acomptes
    where commande_id = new.commande_id and statut = 'verse';

  if v_deja_verse + new.montant > v_ca then
    raise exception 'Le cumul des acomptes (%) dépasserait le total des articles (%) : les frais de livraison ne sont jamais couverts par un acompte.', v_deja_verse + new.montant, v_ca;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_verifier_plafond_acompte_articles on commande_acomptes;
create trigger trg_verifier_plafond_acompte_articles
  before insert on commande_acomptes
  for each row
  execute function verifier_plafond_acompte_articles();
