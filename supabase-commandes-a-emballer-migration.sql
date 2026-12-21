-- ============================================================
-- RAPPEL QUOTIDIEN « COMMANDES À EMBALLER »
-- À exécuter une fois dans l'éditeur SQL Supabase.
-- Nécessite supabase-notifications-migration.sql (table notifications,
-- dedupe_key), supabase-commande-acomptes-migration.sql
-- (commande_acomptes), supabase-acomptes-paye-totalite-migration.sql
-- (commandes.paye_totalite/solde) et supabase-push-notifications-migration.sql
-- (table push_subscriptions). Rejouable sans risque (add column if not
-- exists, create or replace function).
-- ============================================================

-- notif_commandes_a_emballer_actif : activé PAR DÉFAUT (contrairement à
-- rapport_hebdo_actif, désactivé par défaut, voir supabase-rapport-hebdo-
-- migration.sql) — demande explicite : ce rappel doit être utile dès son
-- déploiement, sans action du commerçant dans Paramètres. Un commerçant
-- qui ne veut pas de ce rappel peut le désactiver (section « Notification
-- push »).
alter table businesses
  add column if not exists notif_commandes_a_emballer_actif boolean not null default true;

-- Même piège que rapport_hebdo_actif/visite_guidee_vue : le GRANT UPDATE
-- sur businesses est restreint colonne par colonne (voir
-- supabase-businesses-colonnes-restreintes-migration.sql) — sans cet
-- ajout, l'interrupteur de Paramètres échouerait silencieusement.
grant update (notif_commandes_a_emballer_actif) on businesses to authenticated;

-- ------------------------------------------------------------
-- commandes_a_emballer_par_boutique() : une ligne par commande à
-- emballer, pour chaque boutique ayant notif_commandes_a_emballer_actif =
-- true. Simple SELECT (aucune écriture, aucun effet sur le stock, les
-- totaux ou la caisse) — le regroupement par boutique, le message
-- bilingue (fr/en) et la déduplication quotidienne (clé d'unicité par
-- boutique et par date, voir notifications.dedupe_key) sont construits
-- côté route (app/api/cron/commandes-a-emballer), jamais ici : jamais
-- grantée à authenticated, appelée uniquement via la clé service_role
-- (comme boutique_creer_commande/boutique_changer_statut, voir
-- supabase-boutique-en-ligne-migration.sql).
--
-- « À emballer » = statut 'en_attente' ET (
--   déjà soldée (commandes.solde, posé uniquement par « Solder la
--   commande », voir supabase-acomptes-paye-totalite-migration.sql) —
--   une commande réservée (avec acompte versé) ne redevient prête qu'une
--   fois soldée, jamais avant (exclut donc explicitement les commandes
--   « Réservées » non soldées) ;
--   OU, pour une commande SANS AUCUN acompte versé : pas en attente d'un
--   paiement Mobile Money à livrer (seul cas exclu : rien ne garantit que
--   le paiement sera reçu avant la livraison, donc pas encore prête à
--   emballer) — en paiement à la livraison (espèces), en récupération en
--   boutique, ou déjà payée en totalité sont les trois cas qui, eux,
--   restent prêts, quel que soit le mode de paiement choisi.
-- )
-- Source (créée dans Doka ou reçue du site boutique en ligne) jamais
-- filtrée : les deux comptent exactement de la même façon, aucun
-- traitement particulier pour l'une ou l'autre ici — la commande
-- boutique en ligne est une commande comme une autre une fois créée
-- (voir boutique_creer_commande(), supabase-boutique-en-ligne-
-- migration.sql), seule sa modification reste verrouillée.
-- Commandes livrées ou annulées jamais sélectionnées : statut <>
-- 'en_attente' les exclut d'office.
-- ------------------------------------------------------------
create or replace function commandes_a_emballer_par_boutique()
returns table (
  business_id uuid,
  business_name text,
  langue text,
  numero text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.business_id, b.name, b.langue, c.numero, c.created_at
  from commandes c
  join businesses b on b.id = c.business_id
  where c.statut = 'en_attente'
    and b.notif_commandes_a_emballer_actif = true
    and (
      c.solde = true
      or (
        not exists (
          select 1 from commande_acomptes ca
          where ca.commande_id = c.id and ca.statut = 'verse'
        )
        and not (c.paiement_mode = 'mobile_money' and c.livraison_type = 'livraison' and not c.paye_totalite)
      )
    )
  order by c.business_id, c.created_at;
$$;

grant execute on function commandes_a_emballer_par_boutique() to service_role;

-- ------------------------------------------------------------
-- enregistrer_notification_commandes_a_emballer() : écrit la notification
-- déjà construite côté route (message bilingue fr/en — jamais construit
-- ici, voir app/api/cron/commandes-a-emballer), avec déduplication
-- quotidienne par boutique (clé d'unicité business_id + date du jour,
-- notifications.dedupe_key).
--
-- Piège évité : notifications_dedupe_key_idx (supabase-notifications-
-- migration.sql) est un index UNIQUE PARTIEL (where dedupe_key is not
-- null) — Postgres exige de répéter exactement ce même prédicat dans la
-- clause ON CONFLICT pour qu'il cible cet index ("on conflict
-- (dedupe_key) do nothing" seul lève "there is no unique or exclusion
-- constraint matching the ON CONFLICT specification", vérifié en local).
-- Writes explicitement en PL/pgSQL plutôt qu'un simple upsert PostgREST
-- depuis le client JS pour cette raison précise : l'upsert générique de
-- supabase-js ne sait pas répéter ce prédicat, donc INSERT...ON
-- CONFLICT doit être écrit ici, en SQL pur.
--
-- Avant d'insérer la notification du jour, supprime tout rappel
-- « commandes_a_emballer » PLUS ANCIEN et toujours non lu pour cette
-- boutique (jamais celui du jour même, exclu par dedupe_key is distinct
-- from v_dedupe_key — sinon un réessai le même jour supprimerait puis
-- réinsérerait la notification déjà envoyée, cassant l'idempotence
-- ci-dessous) : un seul rappel visible à la fois dans le centre de
-- notifications, jamais d'empilement de rappels non lus successifs. Un
-- rappel déjà lu par la boutique n'est lui jamais supprimé (son
-- historique reste consultable).
--
-- `found` après l'INSERT reflète si la ligne a vraiment été ajoutée (true)
-- ou ignorée par le ON CONFLICT (false, déjà envoyée aujourd'hui) : la
-- route ne déclenche une vraie notification Web Push que si cette
-- fonction renvoie true, pour ne jamais masser de push en double en cas
-- de réessai de la tâche planifiée le même jour.
-- ------------------------------------------------------------
create or replace function enregistrer_notification_commandes_a_emballer(
  p_business_id uuid,
  p_message text,
  p_lien text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dedupe_key text := 'commandes_a_emballer:' || p_business_id::text || ':' || current_date::text;
begin
  delete from notifications
  where business_id = p_business_id
    and type = 'commandes_a_emballer'
    and lue = false
    and dedupe_key is distinct from v_dedupe_key;

  insert into notifications (business_id, type, message, lien, dedupe_key)
  values (p_business_id, 'commandes_a_emballer', p_message, p_lien, v_dedupe_key)
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  return found;
end;
$$;

grant execute on function enregistrer_notification_commandes_a_emballer(uuid, text, text) to service_role;
