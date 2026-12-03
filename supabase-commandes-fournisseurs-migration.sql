-- ============================================================
-- COMMANDES FOURNISSEURS ET FOURNISSEURS
-- À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-achats-approvisionnement-migration.sql,
-- supabase-articles-prix-vente-migration.sql et
-- supabase-caisse-migration.sql (dont elle réutilise enregistrer_sortie_
-- achat()). Rejouable sans risque (create table if not exists, create or
-- replace function, drop trigger/policy/constraint if exists avant
-- chaque create).
-- Tout ce qui suit reste soumis à module_achats_actif, comme le reste du
-- module Achats : la carte « Achats et approvisionnement » n'affiche ses
-- trois volets (Commandes fournisseurs, Réceptions, Fournisseurs) que si
-- ce drapeau est vrai pour la boutique — aucune vérification séparée
-- côté base, même principe que valider_reception() plus bas.
-- ============================================================

-- ------------------------------------------------------------
-- 0. NORMALISATION DE NOM D'ARTICLE PARTAGÉE
-- Reprise par valider_reception() ci-dessous pour détecter un nom
-- identique après normalisation (accents, tirets, casse, ordre des mots
-- ignorés) — le même calcul que lib/articleMatch.js côté app (suggestions
-- affichées pendant la saisie), mais c'est CETTE fonction, côté base, qui
-- porte le vrai refus à la création : la suggestion app n'est qu'un
-- confort, jamais la seule protection.
-- ------------------------------------------------------------
create extension if not exists unaccent;

create or replace function normaliser_nom_article(p_nom text)
returns text
language sql
immutable
as $$
  select coalesce(
    (
      select string_agg(w, ' ' order by w)
      from unnest(
        string_to_array(
          regexp_replace(
            regexp_replace(lower(unaccent(coalesce(p_nom, ''))), '[-_]', ' ', 'g'),
            '[^a-z0-9 ]', ' ', 'g'
          ),
          ' '
        )
      ) as w
      where w <> ''
    ),
    ''
  );
$$;

-- ------------------------------------------------------------
-- 1. FOURNISSEURS — fiche simple, désactivation plutôt que suppression
-- (même principe que supabase-clients-actif-migration.sql / supabase-
-- articles-actif-migration.sql) : jamais de DELETE direct, seul actif
-- bascule, pour ne jamais perdre l'historique des commandes déjà passées
-- avec ce fournisseur.
-- ------------------------------------------------------------
create table if not exists fournisseurs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  nom text not null,
  telephone text,
  pays text,
  notes text,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists fournisseurs_business_idx on fournisseurs (business_id, nom);

alter table fournisseurs enable row level security;
drop policy if exists "Accès limité à sa boutique" on fournisseurs;
create policy "Accès limité à sa boutique" on fournisseurs for all
  using (business_id in (select id from businesses where owner_id = auth.uid()));

-- ------------------------------------------------------------
-- 2. COMMANDES FOURNISSEURS
-- Numérotation CF-0001 par boutique, même mécanisme que REC-xxxx/RET-xxxx
-- (gerer_numero_reception()/gerer_numero_retour()) : compteur jamais
-- accordé en écriture à authenticated, incrémenté uniquement par le
-- trigger SECURITY DEFINER plus bas.
-- ------------------------------------------------------------
alter table businesses add column if not exists next_numero_commande_fournisseur integer not null default 1;

create table if not exists commandes_fournisseurs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  numero text not null,
  fournisseur_id uuid not null references fournisseurs(id),
  date_commande date not null default current_date,
  taux_change_valeur numeric,
  taux_change_devise text,
  frais_annexes_prevus numeric not null default 0 check (frais_annexes_prevus >= 0),
  statut text not null default 'brouillon', -- 'brouillon' | 'commandee' | 'partiellement_recue' | 'recue' | 'annulee'
  created_at timestamptz not null default now(),
  commandee_at timestamptz,
  cancelled_at timestamptz
);

create index if not exists commandes_fournisseurs_business_idx on commandes_fournisseurs (business_id, created_at desc);
create index if not exists commandes_fournisseurs_fournisseur_idx on commandes_fournisseurs (fournisseur_id);

alter table commandes_fournisseurs drop constraint if exists commandes_fournisseurs_business_numero_unique;
alter table commandes_fournisseurs add constraint commandes_fournisseurs_business_numero_unique unique (business_id, numero);

alter table commandes_fournisseurs enable row level security;
drop policy if exists "Accès limité à sa boutique" on commandes_fournisseurs;
create policy "Accès limité à sa boutique" on commandes_fournisseurs for all
  using (business_id in (select id from businesses where owner_id = auth.uid()));

create or replace function gerer_numero_commande_fournisseur()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero integer;
begin
  if tg_op = 'INSERT' then
    update businesses
      set next_numero_commande_fournisseur = next_numero_commande_fournisseur + 1
      where id = new.business_id
      returning next_numero_commande_fournisseur - 1 into v_numero;
    if not found then
      raise exception 'Boutique introuvable pour l''attribution du numéro de commande fournisseur';
    end if;
    new.numero := 'CF-' || lpad(v_numero::text, 4, '0');
  elsif tg_op = 'UPDATE' then
    new.numero := old.numero;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_numero_commande_fournisseur_insert on commandes_fournisseurs;
create trigger trg_numero_commande_fournisseur_insert
  before insert on commandes_fournisseurs
  for each row
  execute function gerer_numero_commande_fournisseur();

drop trigger if exists trg_numero_commande_fournisseur_update on commandes_fournisseurs;
create trigger trg_numero_commande_fournisseur_update
  before update on commandes_fournisseurs
  for each row
  execute function gerer_numero_commande_fournisseur();

-- ------------------------------------------------------------
-- Verrouillage : "Brouillon modifiable ; commande reçue ou annulée
-- verrouillée" (demande explicite — commandée/partiellement reçue restent
-- donc modifiables, par exemple pour ajuster une ligne avant la
-- livraison). Les seules transitions de statut posées directement par
-- l'app (authenticated) sont brouillon -> commandée et * -> annulée ;
-- commandée/partiellement reçue -> reçue ne se fait que depuis
-- valider_reception() (SECURITY DEFINER), jamais en direct. Suppression
-- directe possible seulement en brouillon, comme les réceptions.
-- ------------------------------------------------------------
create or replace function verrouiller_commande_fournisseur()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if current_user = 'authenticated' and old.statut <> 'brouillon' then
      raise exception 'Seule une commande fournisseur encore en brouillon peut être supprimée.';
    end if;
    return old;
  end if;

  if current_user <> 'authenticated' then
    return new;
  end if;

  if old.statut in ('recue', 'annulee') then
    raise exception 'Une commande fournisseur reçue ou annulée n''est plus modifiable.';
  end if;

  if new.statut is distinct from old.statut then
    if not (
      (old.statut = 'brouillon' and new.statut = 'commandee') or
      (old.statut in ('brouillon', 'commandee', 'partiellement_recue') and new.statut = 'annulee')
    ) then
      raise exception 'Cette transition de statut n''est pas autorisée directement.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_verrouiller_commande_fournisseur_update on commandes_fournisseurs;
create trigger trg_verrouiller_commande_fournisseur_update
  before update on commandes_fournisseurs
  for each row
  execute function verrouiller_commande_fournisseur();

drop trigger if exists trg_verrouiller_commande_fournisseur_delete on commandes_fournisseurs;
create trigger trg_verrouiller_commande_fournisseur_delete
  before delete on commandes_fournisseurs
  for each row
  execute function verrouiller_commande_fournisseur();

-- ------------------------------------------------------------
-- 3. LIGNES DE COMMANDE FOURNISSEUR
-- Même forme que reception_lignes pour la partie "nouvel article décrit"
-- (nom_nouvel_article/categorie_id/unite/image_url) -- l'article n'est
-- créé qu'à la réception qui le reçoit, jamais ici (voir valider_
-- reception() étendue plus bas). quantite_recue est mise à jour
-- uniquement par valider_reception()/annuler_reception(), jamais par
-- l'app en direct.
-- ------------------------------------------------------------
create table if not exists commande_fournisseur_lignes (
  id uuid primary key default gen_random_uuid(),
  commande_fournisseur_id uuid not null references commandes_fournisseurs(id) on delete cascade,
  article_id uuid references articles(id),
  nom_nouvel_article text,
  categorie_id uuid references categories(id),
  unite text,
  image_url text,
  quantite_commandee integer not null check (quantite_commandee > 0),
  quantite_recue integer not null default 0 check (quantite_recue >= 0),
  cout_unitaire_prevu numeric not null default 0 check (cout_unitaire_prevu >= 0),
  created_at timestamptz not null default now(),
  constraint commande_fournisseur_lignes_article_ou_nouveau
    check (article_id is not null or coalesce(trim(nom_nouvel_article), '') <> ''),
  constraint commande_fournisseur_lignes_recue_coherente
    check (quantite_recue <= quantite_commandee)
);

create index if not exists commande_fournisseur_lignes_commande_idx on commande_fournisseur_lignes (commande_fournisseur_id);
create index if not exists commande_fournisseur_lignes_article_idx on commande_fournisseur_lignes (article_id);

alter table commande_fournisseur_lignes enable row level security;
drop policy if exists "Accès limité à sa boutique" on commande_fournisseur_lignes;
create policy "Accès limité à sa boutique" on commande_fournisseur_lignes for all
  using (commande_fournisseur_id in (
    select id from commandes_fournisseurs where business_id in (
      select id from businesses where owner_id = auth.uid()
    )
  ));

create or replace function verrouiller_commande_fournisseur_ligne()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_statut text;
begin
  select statut into v_statut from commandes_fournisseurs where id = coalesce(new.commande_fournisseur_id, old.commande_fournisseur_id);

  if current_user = 'authenticated' and v_statut in ('recue', 'annulee') then
    raise exception 'Une commande fournisseur reçue ou annulée n''est plus modifiable.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_commande_fournisseur_ligne on commande_fournisseur_lignes;
create trigger trg_verrouiller_commande_fournisseur_ligne
  before insert or update or delete on commande_fournisseur_lignes
  for each row
  execute function verrouiller_commande_fournisseur_ligne();

-- ------------------------------------------------------------
-- 4. RÉCEPTION DEPUIS UNE COMMANDE FOURNISSEUR
-- receptions/reception_lignes étendues d'un lien optionnel -- une
-- réception sans commande reste possible (les deux colonnes restent
-- nullable). "on delete set null" : si la commande ou sa ligne est un
-- jour supprimée (seulement possible en brouillon), la réception déjà
-- validée garde son historique propre.
-- ------------------------------------------------------------
alter table receptions add column if not exists commande_fournisseur_id uuid references commandes_fournisseurs(id) on delete set null;
alter table reception_lignes add column if not exists commande_fournisseur_ligne_id uuid references commande_fournisseur_lignes(id) on delete set null;

create index if not exists receptions_commande_fournisseur_idx on receptions (commande_fournisseur_id);
create index if not exists reception_lignes_commande_fournisseur_ligne_idx on reception_lignes (commande_fournisseur_ligne_id);

-- ------------------------------------------------------------
-- valider_reception() reprise à l'identique de supabase-articles-prix-
-- vente-migration.sql (numérotation, coût moyen pondéré, frais groupés/
-- au prorata, création d'un nouvel article sans prix de vente -- rien de
-- tout cela ne change), à trois différences près :
--   a) le refus de nom dupliqué compare désormais les noms normalisés
--      (normaliser_nom_article() plus haut), pas seulement trim/lower ;
--   b) chaque ligne liée à une ligne de commande fournisseur
--      (commande_fournisseur_ligne_id) reporte sa quantité reçue sur
--      cette ligne ;
--   c) la commande fournisseur elle-même passe à 'recue' si toutes ses
--      lignes sont entièrement reçues, sinon 'partiellement_recue' dès
--      qu'au moins une réception a eu lieu -- jamais si elle est déjà
--      'annulee' (une commande annulée reste annulée même si une
--      réception la concernant est validée après coup).
-- ------------------------------------------------------------
create or replace function valider_reception(p_reception_id uuid)
returns receptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reception receptions;
  v_ligne record;
  v_article_id uuid;
  v_stock_actuel integer;
  v_prix_achat_actuel numeric;
  v_frais_annexes_actuel numeric;
  v_nouveau_prix_achat numeric;
  v_nouveaux_frais_annexes numeric;
  v_cout_revient numeric;
  v_total_achat numeric := 0;
  v_cumul_frais numeric := 0;
  v_part numeric;
  v_nb_lignes integer;
  v_rang integer := 0;
  v_commande_fournisseur_id uuid;
  v_total_commandee integer;
  v_total_recue integer;
  v_statut_cf text;
begin
  select * into v_reception from receptions where id = p_reception_id for update;
  if not found then
    raise exception 'Réception introuvable';
  end if;

  if not exists (select 1 from businesses where id = v_reception.business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette réception';
  end if;

  if v_reception.statut <> 'brouillon' then
    raise exception 'Cette réception a déjà été validée ou annulée.';
  end if;

  select count(*) into v_nb_lignes from reception_lignes where reception_id = p_reception_id;
  if v_nb_lignes = 0 then
    raise exception 'Une réception doit contenir au moins une ligne.';
  end if;

  for v_ligne in select * from reception_lignes where reception_id = p_reception_id loop
    if v_ligne.quantite <= 0 then
      raise exception 'Quantité invalide pour une ligne de réception.';
    end if;
    if v_ligne.cout_unitaire < 0 or coalesce(v_ligne.frais_annexes, 0) < 0 then
      raise exception 'Les coûts et frais annexes ne peuvent pas être négatifs.';
    end if;
    if v_ligne.article_id is null and coalesce(trim(v_ligne.nom_nouvel_article), '') = '' then
      raise exception 'Le nom du nouvel article est obligatoire.';
    end if;
    v_total_achat := v_total_achat + (v_ligne.quantite * v_ligne.cout_unitaire);
  end loop;

  if exists (
    select 1 from reception_lignes
    where reception_id = p_reception_id and article_id is null
    group by normaliser_nom_article(nom_nouvel_article)
    having count(*) > 1
  ) then
    raise exception 'Deux lignes ne peuvent pas créer un article du même nom.';
  end if;

  if exists (
    select 1 from reception_lignes rl
    join articles a on a.business_id = v_reception.business_id
      and normaliser_nom_article(a.nom) = normaliser_nom_article(rl.nom_nouvel_article)
    where rl.reception_id = p_reception_id and rl.article_id is null
  ) then
    raise exception 'Un article du même nom existe déjà dans le stock.';
  end if;

  for v_ligne in select * from reception_lignes where reception_id = p_reception_id order by created_at asc, id asc loop
    v_rang := v_rang + 1;
    v_article_id := v_ligne.article_id;

    if v_article_id is null then
      insert into articles (business_id, nom, categorie_id, unite, image_url, prix_achat, frais_annexes, stock, seuil)
      values (
        v_reception.business_id,
        trim(v_ligne.nom_nouvel_article),
        v_ligne.categorie_id,
        coalesce(v_ligne.unite, 'unite'),
        v_ligne.image_url,
        0, 0, 0, 0
      )
      returning id into v_article_id;
    end if;

    select stock, prix_achat, frais_annexes
      into v_stock_actuel, v_prix_achat_actuel, v_frais_annexes_actuel
      from articles where id = v_article_id for update;

    if v_reception.frais_groupes then
      if v_rang = v_nb_lignes then
        v_part := round(v_reception.frais_total - v_cumul_frais, 2);
      elsif v_total_achat > 0 then
        v_part := round(v_reception.frais_total * (v_ligne.quantite * v_ligne.cout_unitaire) / v_total_achat, 2);
        v_cumul_frais := v_cumul_frais + v_part;
      else
        v_part := 0;
      end if;
    else
      v_part := coalesce(v_ligne.frais_annexes, 0);
    end if;

    v_cout_revient := round(v_ligne.cout_unitaire + (v_part / v_ligne.quantite), 2);

    v_nouveau_prix_achat := calculer_cout_moyen_pondere(v_stock_actuel, v_prix_achat_actuel, v_ligne.quantite, v_ligne.cout_unitaire);
    v_nouveaux_frais_annexes := calculer_cout_moyen_pondere(v_stock_actuel, v_frais_annexes_actuel, v_ligne.quantite, v_part / v_ligne.quantite);

    update articles
      set stock = stock + v_ligne.quantite,
          prix_achat = v_nouveau_prix_achat,
          frais_annexes = v_nouveaux_frais_annexes
      where id = v_article_id;

    update reception_lignes
      set article_id = v_article_id,
          frais_repartis = v_part,
          cout_revient_unitaire = v_cout_revient,
          stock_avant = v_stock_actuel,
          stock_apres = v_stock_actuel + v_ligne.quantite,
          prix_achat_moyen_avant = v_prix_achat_actuel,
          prix_achat_moyen_apres = v_nouveau_prix_achat,
          frais_annexes_moyen_avant = v_frais_annexes_actuel,
          frais_annexes_moyen_apres = v_nouveaux_frais_annexes
      where id = v_ligne.id;

    if v_ligne.commande_fournisseur_ligne_id is not null then
      update commande_fournisseur_lignes
        set quantite_recue = quantite_recue + v_ligne.quantite,
            article_id = coalesce(article_id, v_article_id)
        where id = v_ligne.commande_fournisseur_ligne_id;
    end if;
  end loop;

  update receptions set statut = 'validee', validated_at = now()
    where id = p_reception_id
    returning * into v_reception;

  v_commande_fournisseur_id := v_reception.commande_fournisseur_id;
  if v_commande_fournisseur_id is not null then
    select statut into v_statut_cf from commandes_fournisseurs where id = v_commande_fournisseur_id;
    if v_statut_cf is distinct from 'annulee' then
      select coalesce(sum(quantite_commandee), 0), coalesce(sum(quantite_recue), 0)
        into v_total_commandee, v_total_recue
        from commande_fournisseur_lignes
        where commande_fournisseur_id = v_commande_fournisseur_id;
      update commandes_fournisseurs
        set statut = case
          when v_total_recue >= v_total_commandee then 'recue'
          when v_total_recue > 0 then 'partiellement_recue'
          else statut
        end
        where id = v_commande_fournisseur_id;
    end if;
  end if;

  return v_reception;
end;
$$;

grant execute on function valider_reception(uuid) to authenticated;

-- ------------------------------------------------------------
-- annuler_reception() reprise à l'identique de supabase-achats-
-- approvisionnement-migration.sql, étendue pour remettre, pour chaque
-- ligne liée à une commande fournisseur, sa quantité reçue, puis
-- recalculer le statut de cette commande -- jamais si elle est déjà
-- 'annulee' (laissée telle quelle).
-- ------------------------------------------------------------
create or replace function annuler_reception(p_reception_id uuid)
returns receptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reception receptions;
  v_ligne record;
  v_stock_actuel integer;
  v_derniere_reception_id uuid;
  v_commande_fournisseur_id uuid;
  v_total_commandee integer;
  v_total_recue integer;
  v_statut_cf text;
begin
  select * into v_reception from receptions where id = p_reception_id for update;
  if not found then
    raise exception 'Réception introuvable';
  end if;

  if not exists (select 1 from businesses where id = v_reception.business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette réception';
  end if;

  if v_reception.statut <> 'validee' then
    raise exception 'Seule une réception validée peut être annulée.';
  end if;

  for v_ligne in
    select distinct on (article_id) *
    from reception_lignes
    where reception_id = p_reception_id and article_id is not null
    order by article_id, created_at asc, id asc
  loop
    select rl2.reception_id into v_derniere_reception_id
    from reception_lignes rl2
    join receptions r2 on r2.id = rl2.reception_id
    where rl2.article_id = v_ligne.article_id and r2.statut = 'validee'
    order by r2.validated_at desc, r2.created_at desc
    limit 1;

    if v_derniere_reception_id is distinct from p_reception_id then
      raise exception 'Cette réception n''est plus la plus récente pour un de ses articles : corrigez par une nouvelle réception.';
    end if;

    select stock into v_stock_actuel from articles where id = v_ligne.article_id;
    if v_stock_actuel < v_ligne.quantite then
      raise exception 'Le stock actuel ne couvre plus la quantité reçue par cette réception : corrigez par une nouvelle réception.';
    end if;
  end loop;

  for v_ligne in
    select distinct on (article_id) *
    from reception_lignes
    where reception_id = p_reception_id and article_id is not null
    order by article_id, created_at asc, id asc
  loop
    update articles
      set stock = v_ligne.stock_avant,
          prix_achat = v_ligne.prix_achat_moyen_avant,
          frais_annexes = v_ligne.frais_annexes_moyen_avant
      where id = v_ligne.article_id;
  end loop;

  for v_ligne in select * from reception_lignes where reception_id = p_reception_id and commande_fournisseur_ligne_id is not null loop
    update commande_fournisseur_lignes
      set quantite_recue = quantite_recue - v_ligne.quantite
      where id = v_ligne.commande_fournisseur_ligne_id;
  end loop;

  update receptions set statut = 'annulee', cancelled_at = now()
    where id = p_reception_id
    returning * into v_reception;

  v_commande_fournisseur_id := v_reception.commande_fournisseur_id;
  if v_commande_fournisseur_id is not null then
    select statut into v_statut_cf from commandes_fournisseurs where id = v_commande_fournisseur_id;
    if v_statut_cf is distinct from 'annulee' then
      select coalesce(sum(quantite_commandee), 0), coalesce(sum(quantite_recue), 0)
        into v_total_commandee, v_total_recue
        from commande_fournisseur_lignes
        where commande_fournisseur_id = v_commande_fournisseur_id;
      update commandes_fournisseurs
        set statut = case
          when v_total_recue >= v_total_commandee and v_total_recue > 0 then 'recue'
          when v_total_recue > 0 then 'partiellement_recue'
          else 'commandee'
        end
        where id = v_commande_fournisseur_id;
    end if;
  end if;

  return v_reception;
end;
$$;

grant execute on function annuler_reception(uuid) to authenticated;

-- ------------------------------------------------------------
-- 5. PAIEMENTS FOURNISSEUR
-- Jamais modifiable ni supprimable (comme caisse_mouvements/retours) :
-- la seule écriture possible passe par enregistrer_paiement_fournisseur()
-- ou rembourser_paiement_fournisseur() plus bas, toutes deux SECURITY
-- DEFINER. "sens" distingue un paiement normal (sortie, vers le
-- fournisseur) d'un remboursement par le fournisseur (entree) -- les deux
-- partagent la même forme (montant toujours positif, mode, date, note),
-- seul le sens change l'effet sur la caisse et sur le reste dû.
-- ------------------------------------------------------------
create table if not exists commande_fournisseur_paiements (
  id uuid primary key default gen_random_uuid(),
  commande_fournisseur_id uuid not null references commandes_fournisseurs(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  montant numeric not null check (montant > 0),
  mode_paiement text not null check (mode_paiement in ('mobile_money', 'especes', 'virement')),
  type_paiement text not null check (type_paiement in ('marchandise', 'frais_annexes')),
  sens text not null default 'sortie' check (sens in ('sortie', 'entree')),
  date_paiement date not null default current_date,
  note text,
  cle_idempotence text not null,
  created_at timestamptz not null default now(),
  constraint commande_fournisseur_paiements_business_cle_unique unique (business_id, cle_idempotence)
);

create index if not exists commande_fournisseur_paiements_commande_idx on commande_fournisseur_paiements (commande_fournisseur_id);
create index if not exists commande_fournisseur_paiements_business_idx on commande_fournisseur_paiements (business_id);

alter table commande_fournisseur_paiements enable row level security;
drop policy if exists "Lecture limitée à sa boutique" on commande_fournisseur_paiements;
create policy "Lecture limitée à sa boutique" on commande_fournisseur_paiements for select
  using (business_id in (select id from businesses where owner_id = auth.uid()));
drop policy if exists "Modification limitée à sa boutique" on commande_fournisseur_paiements;
create policy "Modification limitée à sa boutique" on commande_fournisseur_paiements for update
  using (business_id in (select id from businesses where owner_id = auth.uid()));
drop policy if exists "Suppression limitée à sa boutique" on commande_fournisseur_paiements;
create policy "Suppression limitée à sa boutique" on commande_fournisseur_paiements for delete
  using (business_id in (select id from businesses where owner_id = auth.uid()));

create or replace function verrouiller_commande_fournisseur_paiement()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'Un paiement fournisseur ne peut être ni créé, ni modifié, ni supprimé directement : il se corrige par une écriture inverse.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_cf_paiement_insert on commande_fournisseur_paiements;
create trigger trg_verrouiller_cf_paiement_insert
  before insert on commande_fournisseur_paiements
  for each row
  execute function verrouiller_commande_fournisseur_paiement();

drop trigger if exists trg_verrouiller_cf_paiement_update on commande_fournisseur_paiements;
create trigger trg_verrouiller_cf_paiement_update
  before update on commande_fournisseur_paiements
  for each row
  execute function verrouiller_commande_fournisseur_paiement();

drop trigger if exists trg_verrouiller_cf_paiement_delete on commande_fournisseur_paiements;
create trigger trg_verrouiller_cf_paiement_delete
  before delete on commande_fournisseur_paiements
  for each row
  execute function verrouiller_commande_fournisseur_paiement();

-- ------------------------------------------------------------
-- Montant total prévu d'une commande (lignes + frais annexes prévus) et
-- montant déjà payé net (sorties - entrées) -- utilisés par
-- enregistrer_paiement_fournisseur() pour plafonner au reste dû, et
-- réutilisables tels quels côté app pour l'affichage (évite de
-- dupliquer le calcul).
-- ------------------------------------------------------------
create or replace function commande_fournisseur_total(p_commande_fournisseur_id uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce(sum(quantite_commandee * cout_unitaire_prevu), 0) + coalesce((select frais_annexes_prevus from commandes_fournisseurs where id = p_commande_fournisseur_id), 0)
  from commande_fournisseur_lignes
  where commande_fournisseur_id = p_commande_fournisseur_id;
$$;

create or replace function commande_fournisseur_paye_net(p_commande_fournisseur_id uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce(sum(case when sens = 'sortie' then montant else -montant end), 0)
  from commande_fournisseur_paiements
  where commande_fournisseur_id = p_commande_fournisseur_id;
$$;

-- ------------------------------------------------------------
-- enregistrer_paiement_fournisseur() : verrouille la commande, plafonne
-- au reste dû, puis appelle enregistrer_sortie_achat() (supabase-caisse-
-- migration.sql) dans la même transaction -- la sortie de caisse et
-- l'écriture du paiement réussissent ou échouent ensemble. Idempotente
-- comme les fonctions de la Caisse : une clé déjà vue renvoie le paiement
-- déjà enregistré sans rien ré-écrire (protège le double clic).
-- ------------------------------------------------------------
create or replace function enregistrer_paiement_fournisseur(
  p_commande_fournisseur_id uuid,
  p_montant numeric,
  p_mode_paiement text,
  p_type_paiement text,
  p_prelevement_marge numeric default 0,
  p_note text default null,
  p_cle_idempotence text default null
)
returns commande_fournisseur_paiements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes_fournisseurs;
  v_paiement commande_fournisseur_paiements;
  v_reste_du numeric;
begin
  select * into v_commande from commandes_fournisseurs where id = p_commande_fournisseur_id for update;
  if not found then
    raise exception 'Commande fournisseur introuvable';
  end if;
  if not exists (select 1 from businesses where id = v_commande.business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette commande fournisseur';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant du paiement doit être supérieur à 0.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour ce paiement.';
  end if;

  select * into v_paiement from commande_fournisseur_paiements where business_id = v_commande.business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_paiement;
  end if;

  v_reste_du := commande_fournisseur_total(p_commande_fournisseur_id) - commande_fournisseur_paye_net(p_commande_fournisseur_id);
  if p_montant > v_reste_du then
    raise exception 'Le paiement (%) dépasse le reste dû (%).', p_montant, v_reste_du;
  end if;

  perform enregistrer_sortie_achat(
    v_commande.business_id,
    p_montant,
    coalesce(p_prelevement_marge, 0),
    v_commande.numero,
    coalesce(p_note, 'Paiement fournisseur ' || v_commande.numero),
    p_cle_idempotence
  );

  insert into commande_fournisseur_paiements (commande_fournisseur_id, business_id, montant, mode_paiement, type_paiement, sens, note, cle_idempotence)
  values (p_commande_fournisseur_id, v_commande.business_id, p_montant, p_mode_paiement, p_type_paiement, 'sortie', nullif(trim(p_note), ''), p_cle_idempotence)
  returning * into v_paiement;

  return v_paiement;
end;
$$;

grant execute on function enregistrer_paiement_fournisseur(uuid, numeric, text, text, numeric, text, text) to authenticated;

-- ------------------------------------------------------------
-- rembourser_paiement_fournisseur() : écriture inverse d'un paiement
-- déjà enregistré -- jamais une modification de la ligne d'origine.
-- Crée une entrée de caisse directement sur le fonds de roulement
-- (jamais via enregistrer_sortie_achat(), qui ne gère que des sorties) :
-- l'argent revient, il ne repart pas.
-- ------------------------------------------------------------
create or replace function rembourser_paiement_fournisseur(
  p_commande_fournisseur_id uuid,
  p_montant numeric,
  p_note text default null,
  p_cle_idempotence text default null
)
returns commande_fournisseur_paiements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes_fournisseurs;
  v_paiement commande_fournisseur_paiements;
begin
  select * into v_commande from commandes_fournisseurs where id = p_commande_fournisseur_id for update;
  if not found then
    raise exception 'Commande fournisseur introuvable';
  end if;
  if not exists (select 1 from businesses where id = v_commande.business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette commande fournisseur';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant remboursé doit être supérieur à 0.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour ce remboursement.';
  end if;

  select * into v_paiement from commande_fournisseur_paiements where business_id = v_commande.business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_paiement;
  end if;

  if not exists (select 1 from caisse_reglages where business_id = v_commande.business_id) then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, commande_id, cle_idempotence)
  values (v_commande.business_id, 'remboursement_fournisseur', 'fonds_roulement', p_montant, coalesce(p_note, 'Remboursement fournisseur ' || v_commande.numero), null, p_cle_idempotence);

  insert into commande_fournisseur_paiements (commande_fournisseur_id, business_id, montant, mode_paiement, type_paiement, sens, note, cle_idempotence)
  values (p_commande_fournisseur_id, v_commande.business_id, p_montant, 'especes', 'marchandise', 'entree', nullif(trim(p_note), ''), p_cle_idempotence)
  returning * into v_paiement;

  return v_paiement;
end;
$$;

grant execute on function rembourser_paiement_fournisseur(uuid, numeric, text, text) to authenticated;
