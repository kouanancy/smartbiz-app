-- ============================================================
-- CAISSE AU RÉEL (fonds de roulement, marge réelle, acomptes en attente,
-- dîme) — section de la Trésorerie, visible uniquement si
-- module_achats_actif est vrai pour la boutique.
-- À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-achats-approvisionnement-migration.sql (module_achats_actif),
-- supabase-acomptes-plafond-articles-migration.sql et
-- supabase-retours-migration.sql.
-- Rejouable sans risque (create table if not exists, create or replace
-- function, drop trigger/policy if exists avant chaque create).
-- ============================================================

-- ------------------------------------------------------------
-- 1. SOURCE UNIQUE DE VÉRITÉ : LE JOURNAL
-- Aucun solde n'est stocké dans un compteur : "fonds de roulement",
-- "marge réelle", "acomptes en attente" et "dîme à verser" se calculent
-- toujours en additionnant caisse_mouvements.montant (signé) filtré sur
-- sa colonne "ligne" — jamais recalculés ni mis en cache ailleurs. Un
-- mouvement n'est jamais modifié ni supprimé une fois inséré (voir le
-- verrouillage plus bas) : une erreur se corrige par une écriture
-- inverse, jamais par une correction en place.
-- cle_idempotence protège le double clic : chaque geste manuel (apport,
-- prélèvement, versement de dîme, sortie d'achat) en fournit une propre ;
-- les mouvements posés par les triggers (acompte, livraison, retour) en
-- dérivent une déterministe à partir de la ligne source, qui ne peut
-- donc jamais être insérée deux fois pour le même événement.
-- ------------------------------------------------------------
create table if not exists caisse_mouvements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  date_mouvement date not null default current_date,
  type text not null,
  ligne text not null check (ligne in ('fonds_roulement', 'marge_reelle', 'acomptes_attente', 'dime_a_verser')),
  montant numeric not null,
  libelle text,
  commande_id uuid references commandes(id),
  commande_acompte_id uuid references commande_acomptes(id),
  retour_id uuid references retours(id),
  cle_idempotence text not null,
  created_at timestamptz not null default now(),
  constraint caisse_mouvements_business_cle_unique unique (business_id, cle_idempotence)
);

create index if not exists caisse_mouvements_business_date_idx on caisse_mouvements (business_id, date_mouvement desc, created_at desc);
create index if not exists caisse_mouvements_business_ligne_idx on caisse_mouvements (business_id, ligne);
create index if not exists caisse_mouvements_commande_idx on caisse_mouvements (commande_id);

alter table caisse_mouvements enable row level security;

-- Policies UPDATE/DELETE posées (en plus de SELECT) pour la même raison
-- que sur retours/retour_lignes : sans policy du tout pour une commande,
-- PostgreSQL refuse silencieusement (0 ligne visible/affectée, aucune
-- erreur) plutôt que de laisser le trigger ci-dessous s'exécuter et
-- lever son message explicite -- l'absence de policy ne vaut donc pas
-- verrouillage ici, juste un refus muet moins clair. C'est bien le
-- trigger, pas l'absence de policy, qui porte le vrai verrouillage.
-- Aucune policy INSERT : un BEFORE INSERT s'exécute avant toute
-- vérification RLS, le trigger lève donc son message avant que
-- l'absence de policy n'entre en jeu.
drop policy if exists "Lecture limitée à sa boutique" on caisse_mouvements;
create policy "Lecture limitée à sa boutique" on caisse_mouvements for select
  using (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "Modification limitée à sa boutique" on caisse_mouvements;
create policy "Modification limitée à sa boutique" on caisse_mouvements for update
  using (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "Suppression limitée à sa boutique" on caisse_mouvements;
create policy "Suppression limitée à sa boutique" on caisse_mouvements for delete
  using (business_id in (select id from businesses where owner_id = auth.uid()));

-- Verrouillage inconditionnel, comme verrouiller_retour()
-- (supabase-retours-migration.sql) plutôt que le verrouillage
-- conditionnel des réceptions (brouillon/validée) : une ligne de journal
-- n'a pas d'état "brouillon", elle est définitive dès sa création par une
-- fonction SECURITY DEFINER, qui ne s'exécute jamais sous 'authenticated'
-- et n'est donc jamais bloquée par ce trigger.
create or replace function verrouiller_caisse_mouvement()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'Un mouvement de caisse ne peut être ni créé, ni modifié, ni supprimé directement : il se corrige par une écriture inverse.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_caisse_mouvement_insert on caisse_mouvements;
create trigger trg_verrouiller_caisse_mouvement_insert
  before insert on caisse_mouvements
  for each row
  execute function verrouiller_caisse_mouvement();

drop trigger if exists trg_verrouiller_caisse_mouvement_update on caisse_mouvements;
create trigger trg_verrouiller_caisse_mouvement_update
  before update on caisse_mouvements
  for each row
  execute function verrouiller_caisse_mouvement();

drop trigger if exists trg_verrouiller_caisse_mouvement_delete on caisse_mouvements;
create trigger trg_verrouiller_caisse_mouvement_delete
  before delete on caisse_mouvements
  for each row
  execute function verrouiller_caisse_mouvement();

-- Vue de lecture des soldes courants (une ligne par boutique ayant au
-- moins un mouvement) — simple addition du journal, jamais un cache :
-- toujours à jour, protégée par la même RLS que caisse_mouvements (une
-- vue ne contourne pas les policies de sa table source). "disponible"
-- est déjà calculé ici (marge_reelle - dime_a_verser) pour éviter de
-- redupliquer cette soustraction côté app à chaque usage.
create or replace view caisse_soldes as
select
  business_id,
  coalesce(sum(montant) filter (where ligne = 'fonds_roulement'), 0) as fonds_roulement,
  coalesce(sum(montant) filter (where ligne = 'marge_reelle'), 0) as marge_reelle,
  coalesce(sum(montant) filter (where ligne = 'acomptes_attente'), 0) as acomptes_attente,
  coalesce(sum(montant) filter (where ligne = 'dime_a_verser'), 0) as dime_a_verser,
  coalesce(sum(montant) filter (where ligne = 'marge_reelle'), 0) - coalesce(sum(montant) filter (where ligne = 'dime_a_verser'), 0) as marge_disponible
from caisse_mouvements
group by business_id;

-- ------------------------------------------------------------
-- 2. RÉGLAGES — un réglage par boutique : son existence même est ce qui
-- rend la Caisse active (écran d'initialisation tant qu'absent, voir
-- initialiser_caisse() plus bas). date_depart est immuable après coup
-- (UPDATE direct force new.date_depart := old.date_depart, à nouveau
-- comme numero sur les réceptions/retours) : revenir en arrière
-- rattacherait rétroactivement des événements déjà écartés du journal à
-- l'initialisation. dime_active/taux_dime restent modifiables directement
-- (Paramètres de la Trésorerie) : aucun impact sur l'historique déjà
-- inscrit au journal, seulement sur les prochains calculs de dîme.
-- ------------------------------------------------------------
create table if not exists caisse_reglages (
  business_id uuid primary key references businesses(id) on delete cascade,
  date_depart date not null,
  dime_active boolean not null default true,
  taux_dime numeric not null default 0.10 check (taux_dime >= 0 and taux_dime <= 1),
  created_at timestamptz not null default now()
);

alter table caisse_reglages enable row level security;
drop policy if exists "Accès limité à sa boutique" on caisse_reglages;
create policy "Accès limité à sa boutique" on caisse_reglages for all
  using (business_id in (select id from businesses where owner_id = auth.uid()));

create or replace function verrouiller_caisse_reglages()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      raise exception 'La caisse s''initialise uniquement depuis l''écran d''initialisation.';
    end if;
    new.date_depart := old.date_depart;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_caisse_reglages_insert on caisse_reglages;
create trigger trg_verrouiller_caisse_reglages_insert
  before insert on caisse_reglages
  for each row
  execute function verrouiller_caisse_reglages();

drop trigger if exists trg_verrouiller_caisse_reglages_update on caisse_reglages;
create trigger trg_verrouiller_caisse_reglages_update
  before update on caisse_reglages
  for each row
  execute function verrouiller_caisse_reglages();

-- ------------------------------------------------------------
-- 3. INITIALISATION — transaction atomique : pose les réglages puis les
-- trois écritures d'ouverture (une par ligne, omise si le solde saisi est
-- 0 — la somme du journal vaut alors 0 que la ligne existe ou non).
-- "Acomptes en attente" n'a volontairement aucun solde d'ouverture (non
-- demandé par l'écran d'initialisation) : les acomptes déjà en attente
-- avant la date de départ restent simplement hors caisse, comme toute
-- donnée antérieure (voir le principe général ci-dessus et les triggers
-- plus bas, qui n'écrivent jamais pour un événement daté avant
-- date_depart).
-- ------------------------------------------------------------
create or replace function initialiser_caisse(
  p_business_id uuid,
  p_date_depart date,
  p_solde_fonds numeric default 0,
  p_solde_marge numeric default 0,
  p_solde_dime numeric default 0,
  p_dime_active boolean default true,
  p_taux_dime numeric default 0.10
)
returns caisse_reglages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reglages caisse_reglages;
begin
  if not exists (select 1 from businesses where id = p_business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;

  if p_date_depart > current_date then
    raise exception 'La date de départ de la caisse ne peut pas être dans le futur.';
  end if;

  if exists (select 1 from caisse_reglages where business_id = p_business_id) then
    raise exception 'La caisse de cette boutique est déjà initialisée.';
  end if;

  insert into caisse_reglages (business_id, date_depart, dime_active, taux_dime)
  values (p_business_id, p_date_depart, coalesce(p_dime_active, true), coalesce(p_taux_dime, 0.10))
  returning * into v_reglages;

  if coalesce(p_solde_fonds, 0) <> 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, p_date_depart, 'ouverture', 'fonds_roulement', p_solde_fonds, 'Solde d''ouverture', 'ouverture:' || p_business_id || ':fonds_roulement');
  end if;

  if coalesce(p_solde_marge, 0) <> 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, p_date_depart, 'ouverture', 'marge_reelle', p_solde_marge, 'Solde d''ouverture', 'ouverture:' || p_business_id || ':marge_reelle');
  end if;

  if coalesce(p_solde_dime, 0) <> 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, p_date_depart, 'ouverture', 'dime_a_verser', p_solde_dime, 'Solde d''ouverture', 'ouverture:' || p_business_id || ':dime_a_verser');
  end if;

  return v_reglages;
end;
$$;

grant execute on function initialiser_caisse(uuid, date, numeric, numeric, numeric, boolean, numeric) to authenticated;

-- ------------------------------------------------------------
-- 4. ALIMENTATION AUTOMATIQUE
-- caisse_active() : la caisse n'écrit jamais pour un événement antérieur
-- à son initialisation ou à sa date de départ — "aucune donnée antérieure
-- à la date de départ n'est rattachée". Appelée par chaque trigger
-- ci-dessous avant toute écriture ; aucune exception levée si elle
-- renvoie faux, le reste de l'opération (acompte, livraison, retour...)
-- continue normalement, seule la caisse n'en tient pas compte.
-- ------------------------------------------------------------
create or replace function caisse_active(p_business_id uuid, p_date date)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1 from caisse_reglages
    where business_id = p_business_id and date_depart <= p_date
  );
$$;

-- --- 4.1 Acompte reçu (commande_acomptes, INSERT statut 'verse') -------
-- date_versement est la date de l'événement (toujours "aujourd'hui" par
-- défaut, mais modifiable à la saisie) : un acompte antérieurement daté
-- à la date de départ, saisi après coup, reste hors caisse — exactement
-- le cas "commande antérieure à la date de départ" si son seul acompte
-- porte une date antérieure.
create or replace function caisse_sur_acompte_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'verse' and caisse_active(new.business_id, new.date_versement) then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, commande_acompte_id, cle_idempotence)
    values (new.business_id, new.date_versement, 'acompte_recu', 'acomptes_attente', new.montant, 'Acompte reçu', new.commande_id, new.id, 'acompte_recu:' || new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_acompte_insert on commande_acomptes;
create trigger trg_caisse_sur_acompte_insert
  after insert on commande_acomptes
  for each row
  execute function caisse_sur_acompte_insert();

-- --- 4.2 Acompte remboursé (commande_acomptes, UPDATE -> 'rembourse') --
-- Déclenché par rembourser_acomptes_a_annulation() (supabase-commande-
-- acomptes-migration.sql), sans aucune modification de cette fonction.
-- La reprise n'a lieu que si la réception avait elle-même été inscrite au
-- journal (sinon : acompte reçu avant la date de départ, jamais compté,
-- donc jamais à reprendre non plus).
create or replace function caisse_sur_acompte_rembourse()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'rembourse' and old.statut = 'verse'
     and exists (select 1 from caisse_mouvements where commande_acompte_id = new.id and type = 'acompte_recu')
  then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, commande_acompte_id, cle_idempotence)
    values (new.business_id, current_date, 'acompte_rembourse', 'acomptes_attente', -new.montant, 'Acompte remboursé (annulation)', new.commande_id, new.id, 'acompte_rembourse:' || new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_acompte_rembourse on commande_acomptes;
create trigger trg_caisse_sur_acompte_rembourse
  after update on commande_acomptes
  for each row
  execute function caisse_sur_acompte_rembourse();

-- --- 4.3 Commande payée en totalité à l'avance (INSERT) ----------------
-- Même traitement qu'un acompte : "Déjà payé" (Mobile Money ou non) est
-- de l'argent reçu avant livraison, pas encore réparti entre coût et
-- marge — compté dans la même ligne "Acomptes en attente".
create or replace function caisse_sur_commande_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.paye_totalite and caisse_active(new.business_id, current_date) then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
    values (new.business_id, current_date, 'paye_totalite_recu', 'acomptes_attente', new.ca, 'Commande payée en totalité à l''avance', new.id, 'paye_totalite_recu:' || new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_commande_insert on commandes;
create trigger trg_caisse_sur_commande_insert
  after insert on commandes
  for each row
  execute function caisse_sur_commande_insert();

-- --- 4.4 Annulation d'une commande payée en totalité à l'avance --------
-- Symétrique de caisse_sur_acompte_rembourse(), pour le cas qui n'a pas
-- de ligne commande_acomptes du tout.
create or replace function caisse_sur_commande_annulation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'annulee' and old.statut <> 'annulee' and old.paye_totalite
     and exists (select 1 from caisse_mouvements where commande_id = new.id and type = 'paye_totalite_recu')
  then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
    values (new.business_id, current_date, 'paye_totalite_rembourse', 'acomptes_attente', -new.ca, 'Commande payée en totalité à l''avance, annulée', new.id, 'paye_totalite_rembourse:' || new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_commande_annulation on commandes;
create trigger trg_caisse_sur_commande_annulation
  after update on commandes
  for each row
  execute function caisse_sur_commande_annulation();

-- --- 4.5 Livraison d'une commande ---------------------------------------
-- Fonds de roulement += coût de revient réel des articles livrés (prix
-- d'achat + frais annexes, y compris les lignes offertes — leur coût
-- réel a bien été acheté, seul prix_vente=0 les exclut du CA) ; marge
-- réelle += commandes.marge (déjà figée, cadeaux compris, au moment de la
-- création, voir app/(app)/nouvelle/page.js) ; acomptes en attente -=
-- strictement ce qui avait été inscrit au journal pour CETTE commande
-- (jamais recalculé depuis commande_acomptes directement, pour ne
-- jamais faire passer la ligne au négatif si une partie des acomptes de
-- cette commande est antérieure à la date de départ). Les frais de
-- livraison (commandes.livraison_frais) ne génèrent VOLONTAIREMENT aucune
-- écriture : ils ne sont déjà comptés ni dans commandes.ca ni dans
-- commandes.marge (voir supabase-acomptes-plafond-articles-migration.sql
-- et README.md, section Acomptes) — les compter ici créerait un double
-- compte d'un montant jamais compté comme revenu ou coût ailleurs.
create or replace function caisse_sur_commande_livraison()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cout_revient numeric;
  v_deja_en_attente numeric;
  v_dime numeric;
  v_reglages caisse_reglages;
begin
  if new.statut <> 'livree' or old.statut = 'livree' then
    return new;
  end if;
  if not caisse_active(new.business_id, current_date) then
    return new;
  end if;

  select coalesce(sum(cl.quantite * (cl.prix_achat + coalesce(cl.frais_annexes, 0))), 0)
    into v_cout_revient
    from commande_lignes cl
    where cl.commande_id = new.id;

  -- Toujours insérées, même à 0 F (article acheté à 0 F, ou commande
  -- sans aucune marge) : caisse_sur_retour() plus bas repère une
  -- livraison déjà suivie par la caisse via l'EXISTENCE de la ligne
  -- "fonds_roulement" de type 'livraison' pour cette commande, jamais via
  -- son montant -- l'omettre quand elle vaut 0 casserait silencieusement
  -- cette détection pour toute commande dont le coût de revient ou la
  -- marge tombe exactement à 0.
  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
  values (new.business_id, current_date, 'livraison', 'fonds_roulement', v_cout_revient, 'Livraison ' || new.numero, new.id, 'livraison:' || new.id || ':fonds');

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
  values (new.business_id, current_date, 'livraison', 'marge_reelle', new.marge, 'Livraison ' || new.numero, new.id, 'livraison:' || new.id || ':marge');

  select coalesce(sum(montant), 0) into v_deja_en_attente
    from caisse_mouvements
    where commande_id = new.id and ligne = 'acomptes_attente';

  if v_deja_en_attente <> 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
    values (new.business_id, current_date, 'livraison_solde_acompte', 'acomptes_attente', -v_deja_en_attente, 'Livraison ' || new.numero || ' : acompte réparti', new.id, 'livraison:' || new.id || ':acomptes');
  end if;

  select * into v_reglages from caisse_reglages where business_id = new.business_id;
  if v_reglages.dime_active and new.marge > 0 then
    v_dime := ceil((v_reglages.taux_dime * new.marge) / 5.0) * 5;
    if v_dime > 0 then
      insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
      values (new.business_id, current_date, 'dime_commande', 'dime_a_verser', v_dime, 'Dîme sur ' || new.numero, new.id, 'livraison:' || new.id || ':dime');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_commande_livraison on commandes;
create trigger trg_caisse_sur_commande_livraison
  after update on commandes
  for each row
  execute function caisse_sur_commande_livraison();

-- --- 4.6 Retour d'articles livrés --------------------------------------
-- N'écrit que si la livraison d'origine avait elle-même été inscrite au
-- journal (sinon : commande livrée avant la date de départ, jamais
-- comptée, donc rien à reprendre). Le montant remboursé (retours.montant)
-- se répartit exactement comme à la livraison : coût de revient
-- (retours.montant - retours.marge) sur le fonds de roulement, marge sur
-- la marge réelle — leur somme reste bien le montant remboursé, sans
-- double compte. La dîme déjà inscrite pour cette commande est
-- recalculée sur la marge nette de TOUS ses retours (celui-ci compris) et
-- ajustée de la différence, qui peut être négative — un compteur "dîme à
-- verser" négatif est explicitement autorisé (vient en déduction des
-- commandes suivantes) : aucun plancher à 0 ici.
create or replace function caisse_sur_retour()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cout_revient numeric;
  v_commande commandes;
  v_dime_deja numeric;
  v_marge_nette numeric;
  v_dime_cible numeric;
  v_ecart numeric;
begin
  if not exists (select 1 from caisse_mouvements where commande_id = new.commande_id and type = 'livraison' and ligne = 'fonds_roulement') then
    return new;
  end if;
  if not caisse_active(new.business_id, current_date) then
    return new;
  end if;

  v_cout_revient := new.montant - new.marge;

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, retour_id, cle_idempotence)
  values (new.business_id, current_date, 'retour', 'fonds_roulement', -v_cout_revient, 'Retour ' || new.numero, new.commande_id, new.id, 'retour:' || new.id || ':fonds');

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, retour_id, cle_idempotence)
  values (new.business_id, current_date, 'retour', 'marge_reelle', -new.marge, 'Retour ' || new.numero, new.commande_id, new.id, 'retour:' || new.id || ':marge');

  select coalesce(sum(montant), 0) into v_dime_deja
    from caisse_mouvements
    where commande_id = new.commande_id and ligne = 'dime_a_verser';

  if v_dime_deja <> 0 then
    select * into v_commande from commandes where id = new.commande_id;
    select v_commande.marge - coalesce(sum(r.marge), 0) into v_marge_nette
      from retours r where r.commande_id = new.commande_id;
    v_dime_cible := case when v_marge_nette > 0 then ceil((
        (select taux_dime from caisse_reglages where business_id = new.business_id) * v_marge_nette
      ) / 5.0) * 5 else 0 end;
    v_ecart := v_dime_cible - v_dime_deja;
    if v_ecart <> 0 then
      insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, retour_id, cle_idempotence)
      values (new.business_id, current_date, 'dime_ajustement_retour', 'dime_a_verser', v_ecart, 'Dîme ajustée après retour ' || new.numero, new.commande_id, new.id, 'retour:' || new.id || ':dime');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_caisse_sur_retour on retours;
create trigger trg_caisse_sur_retour
  after insert on retours
  for each row
  execute function caisse_sur_retour();

-- ------------------------------------------------------------
-- 5. GESTES MANUELS — chacun verrouille la boutique (select ... for
-- update sur businesses, même principe que valider_reception()) avant de
-- relire les soldes courants depuis le journal, pour qu'aucune caisse ne
-- devienne jamais négative même en cas de double clic ou d'appels
-- concurrents. p_cle_idempotence vient du client (un identifiant unique
-- généré à l'ouverture du formulaire) : si elle existe déjà, l'appel est
-- un double clic sur un geste déjà enregistré -- renvoyé tel quel, sans
-- rien ré-écrire ni lever d'erreur.
-- ------------------------------------------------------------
create or replace function caisse_apport_fonds(p_business_id uuid, p_montant numeric, p_note text, p_cle_idempotence text)
returns caisse_mouvements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mouvement caisse_mouvements;
begin
  perform 1 from businesses where id = p_business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;
  if not exists (select 1 from caisse_reglages where business_id = p_business_id) then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant de l''apport doit être supérieur à 0.';
  end if;

  select * into v_mouvement from caisse_mouvements where business_id = p_business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_mouvement;
  end if;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, 'apport', 'fonds_roulement', p_montant, nullif(trim(p_note), ''), p_cle_idempotence)
  returning * into v_mouvement;

  return v_mouvement;
end;
$$;

grant execute on function caisse_apport_fonds(uuid, numeric, text, text) to authenticated;

create or replace function caisse_prelever_personnel(p_business_id uuid, p_montant numeric, p_note text, p_cle_idempotence text)
returns caisse_mouvements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mouvement caisse_mouvements;
  v_marge_disponible numeric;
begin
  perform 1 from businesses where id = p_business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;
  if not exists (select 1 from caisse_reglages where business_id = p_business_id) then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant du prélèvement doit être supérieur à 0.';
  end if;

  select * into v_mouvement from caisse_mouvements where business_id = p_business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_mouvement;
  end if;

  select marge_disponible into v_marge_disponible from caisse_soldes where business_id = p_business_id;
  v_marge_disponible := coalesce(v_marge_disponible, 0);
  if p_montant > v_marge_disponible then
    raise exception 'Marge disponible insuffisante : il manque % F.', round(p_montant - v_marge_disponible);
  end if;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, 'prelevement', 'marge_reelle', -p_montant, nullif(trim(p_note), ''), p_cle_idempotence)
  returning * into v_mouvement;

  return v_mouvement;
end;
$$;

grant execute on function caisse_prelever_personnel(uuid, numeric, text, text) to authenticated;

-- Verse tout ou partie de la dîme accumulée : prise sur la marge réelle
-- (qui la "contenait" déjà), jamais sur le fonds de roulement — payer la
-- dîme n'achète pas de stock. Plafonnée au compteur ET à la marge réelle
-- disponible (pas "disponible" au sens marge_disponible ici : la dîme
-- elle-même fait partie de ce qui est prélevé sur la marge, la comparer à
-- marge_disponible = marge_reelle - dime_a_verser refuserait à tort tout
-- versement tant que la dîme n'est pas déjà payée).
create or replace function caisse_verser_dime(p_business_id uuid, p_montant numeric, p_note text, p_cle_idempotence text)
returns caisse_mouvements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mouvement caisse_mouvements;
  v_dime numeric;
  v_marge numeric;
begin
  perform 1 from businesses where id = p_business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;
  if not exists (select 1 from caisse_reglages where business_id = p_business_id) then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant versé doit être supérieur à 0.';
  end if;

  select * into v_mouvement from caisse_mouvements where business_id = p_business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_mouvement;
  end if;

  select dime_a_verser, marge_reelle into v_dime, v_marge from caisse_soldes where business_id = p_business_id;
  v_dime := coalesce(v_dime, 0);
  v_marge := coalesce(v_marge, 0);

  if v_dime <= 0 or p_montant > v_dime then
    raise exception 'Le montant versé ne peut pas dépasser la dîme à verser (% F).', round(greatest(v_dime, 0));
  end if;
  if p_montant > v_marge then
    raise exception 'Marge réelle insuffisante pour verser cette dîme : il manque % F.', round(p_montant - v_marge);
  end if;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, 'dime_verse', 'marge_reelle', -p_montant, coalesce(nullif(trim(p_note), ''), 'Versement de la dîme'), p_cle_idempotence || ':marge');

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, 'dime_verse', 'dime_a_verser', -p_montant, coalesce(nullif(trim(p_note), ''), 'Versement de la dîme'), p_cle_idempotence || ':dime')
  returning * into v_mouvement;

  return v_mouvement;
end;
$$;

grant execute on function caisse_verser_dime(uuid, numeric, text, text) to authenticated;

-- ------------------------------------------------------------
-- 6. SORTIES POUR ACHATS — appelée par ce prompt (tests directs) et par
-- le futur module Commandes fournisseurs (chaque paiement fournisseur).
-- Prise d'office sur le fonds de roulement ; p_prelevement_marge (0 par
-- défaut) est le montant que l'UTILISATEUR choisit explicitement de
-- prélever sur la marge disponible en complément (jamais déduit
-- automatiquement) -- tracé comme un transfert distinct "Marge vers
-- achats" avant la sortie elle-même, pour que le journal montre
-- clairement d'où vient chaque franc dépensé. Aucune caisse négative :
-- tout manque est signalé par une exception dédiée, montant exact inclus,
-- avant toute écriture.
-- ------------------------------------------------------------
create or replace function enregistrer_sortie_achat(
  p_business_id uuid,
  p_montant numeric,
  p_prelevement_marge numeric default 0,
  p_reference text default null,
  p_libelle text default null,
  p_cle_idempotence text default null
)
returns caisse_mouvements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mouvement caisse_mouvements;
  v_fonds numeric;
  v_marge_disponible numeric;
  v_prelevement numeric := coalesce(p_prelevement_marge, 0);
begin
  perform 1 from businesses where id = p_business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;
  if not exists (select 1 from caisse_reglages where business_id = p_business_id) then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant de la sortie doit être supérieur à 0.';
  end if;
  if v_prelevement < 0 then
    raise exception 'Le prélèvement sur la marge ne peut pas être négatif.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour cette sortie.';
  end if;

  select * into v_mouvement from caisse_mouvements where business_id = p_business_id and cle_idempotence = p_cle_idempotence || ':sortie';
  if found then
    return v_mouvement;
  end if;

  select fonds_roulement, marge_disponible into v_fonds, v_marge_disponible from caisse_soldes where business_id = p_business_id;
  v_fonds := coalesce(v_fonds, 0);
  v_marge_disponible := coalesce(v_marge_disponible, 0);

  if v_prelevement > v_marge_disponible then
    raise exception 'Marge disponible insuffisante pour ce prélèvement : il manque % F.', round(v_prelevement - v_marge_disponible);
  end if;

  if v_fonds + v_prelevement < p_montant then
    raise exception 'Fonds de roulement et marge insuffisants pour cette sortie : il manque % F.', round(p_montant - v_fonds - v_prelevement);
  end if;

  if v_prelevement > 0 then
    insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, 'transfert_marge_achats', 'marge_reelle', -v_prelevement, coalesce(p_libelle, 'Transfert marge vers achats'), p_cle_idempotence || ':transfert_marge');
    insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, 'transfert_marge_achats', 'fonds_roulement', v_prelevement, coalesce(p_libelle, 'Transfert marge vers achats'), p_cle_idempotence || ':transfert_fonds');
  end if;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, 'sortie_achat', 'fonds_roulement', -p_montant, coalesce(p_libelle, p_reference), p_cle_idempotence || ':sortie')
  returning * into v_mouvement;

  return v_mouvement;
end;
$$;

grant execute on function enregistrer_sortie_achat(uuid, numeric, numeric, text, text, text) to authenticated;
