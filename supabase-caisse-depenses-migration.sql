-- ============================================================
-- DÉPENSES DE CAISSE — sorties d'argent qui ne sont pas des achats de
-- stock (campagne, cadeaux hors stock, abonnements, emballage,
-- transport, autre). À exécuter une fois dans l'éditeur SQL Supabase,
-- après supabase-caisse-migration.sql (dont elle réutilise caisse_
-- soldes/caisse_reglages, sans les modifier). Rejouable sans risque
-- (create table if not exists, create or replace function, drop
-- trigger/policy if exists avant chaque create).
-- Comme le reste du module Achats, visible et utilisable uniquement si
-- business.module_achats_actif est vrai pour la boutique — vérifié
-- côté app (pages), aucune vérification séparée côté base, même
-- principe que le reste de ce module.
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLE — jamais modifiée ni supprimée une fois créée (comme
-- caisse_mouvements/commande_fournisseur_paiements) : une erreur se
-- corrige par une écriture inverse, posée ici par une nouvelle ligne
-- sens='annulation' qui pointe vers la dépense d'origine (depense_
-- annulee_id), jamais par une modification en place. "montant" est
-- toujours positif, y compris sur une ligne d'annulation (elle reprend
-- le montant de la dépense annulée) ; seul le sens change l'effet net.
-- "source" porte le choix "Prélever sur" (fonds_roulement ou
-- marge_reelle — affiché à l'utilisateur sous le nom "Marge
-- disponible", hors dîme à verser, voir enregistrer_depense() plus
-- bas). "caisse_mouvement_id" référence l'écriture posée dans le
-- journal pour cette dépense précise.
-- ------------------------------------------------------------
create table if not exists caisse_depenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  date_depense date not null default current_date,
  montant numeric not null check (montant > 0),
  categorie text not null check (categorie in ('campagne_marketing', 'cadeaux_hors_stock', 'abonnements_souscriptions', 'emballage', 'transport', 'autre')),
  libelle text not null check (trim(libelle) <> ''),
  note text,
  source text not null check (source in ('marge_reelle', 'fonds_roulement')),
  sens text not null default 'sortie' check (sens in ('sortie', 'annulation')),
  depense_annulee_id uuid references caisse_depenses(id),
  motif_annulation text,
  caisse_mouvement_id uuid references caisse_mouvements(id),
  cle_idempotence text not null,
  created_at timestamptz not null default now(),
  constraint caisse_depenses_business_cle_unique unique (business_id, cle_idempotence),
  constraint caisse_depenses_annulation_coherente check (
    (sens = 'sortie' and depense_annulee_id is null and motif_annulation is null) or
    (sens = 'annulation' and depense_annulee_id is not null and coalesce(trim(motif_annulation), '') <> '')
  )
);

create index if not exists caisse_depenses_business_date_idx on caisse_depenses (business_id, date_depense desc, created_at desc);
create index if not exists caisse_depenses_business_categorie_idx on caisse_depenses (business_id, categorie);
create index if not exists caisse_depenses_annulee_idx on caisse_depenses (depense_annulee_id);

alter table caisse_depenses enable row level security;

drop policy if exists "Lecture limitée à sa boutique" on caisse_depenses;
create policy "Lecture limitée à sa boutique" on caisse_depenses for select
  using (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "Modification limitée à sa boutique" on caisse_depenses;
create policy "Modification limitée à sa boutique" on caisse_depenses for update
  using (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "Suppression limitée à sa boutique" on caisse_depenses;
create policy "Suppression limitée à sa boutique" on caisse_depenses for delete
  using (business_id in (select id from businesses where owner_id = auth.uid()));

-- Verrouillage inconditionnel, comme caisse_mouvements/commande_
-- fournisseur_paiements : la seule écriture possible passe par
-- enregistrer_depense()/annuler_depense() plus bas, toutes deux
-- SECURITY DEFINER, qui ne s'exécutent jamais sous 'authenticated'.
create or replace function verrouiller_caisse_depense()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'Une dépense ne peut être ni créée, ni modifiée, ni supprimée directement : elle se corrige par une annulation.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_caisse_depense_insert on caisse_depenses;
create trigger trg_verrouiller_caisse_depense_insert
  before insert on caisse_depenses
  for each row
  execute function verrouiller_caisse_depense();

drop trigger if exists trg_verrouiller_caisse_depense_update on caisse_depenses;
create trigger trg_verrouiller_caisse_depense_update
  before update on caisse_depenses
  for each row
  execute function verrouiller_caisse_depense();

drop trigger if exists trg_verrouiller_caisse_depense_delete on caisse_depenses;
create trigger trg_verrouiller_caisse_depense_delete
  before delete on caisse_depenses
  for each row
  execute function verrouiller_caisse_depense();

-- ------------------------------------------------------------
-- 2. ENREGISTREMENT — verrouille la boutique (même principe que
-- enregistrer_sortie_achat()), refuse toute date antérieure à la date
-- de départ de la caisse ou dans le futur, puis débite STRICTEMENT la
-- ligne choisie : contrairement à enregistrer_sortie_achat() (achats/
-- paiements fournisseur, où un complément entre les deux lignes est
-- une option explicite de l'utilisateur), une dépense n'a par demande
-- explicite AUCUN complément automatique d'une ligne à l'autre — le
-- solde insuffisant de la ligne choisie est un refus pur et simple,
-- montant manquant inclus, jamais une bascule silencieuse vers
-- l'autre ligne. "Marge disponible" (p_source = 'marge_reelle') est
-- bien comparée à marge_disponible (marge_reelle - dime_a_verser,
-- voir caisse_soldes), jamais à marge_reelle seule : la dîme déjà due
-- n'est jamais elle-même disponible pour une dépense.
-- ------------------------------------------------------------
create or replace function enregistrer_depense(
  p_business_id uuid,
  p_montant numeric,
  p_categorie text,
  p_libelle text,
  p_source text,
  p_note text default null,
  p_date date default current_date,
  p_cle_idempotence text default null
)
returns caisse_depenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_depense caisse_depenses;
  v_mouvement caisse_mouvements;
  v_reglages caisse_reglages;
  v_fonds numeric;
  v_marge_disponible numeric;
  v_disponible numeric;
  v_ligne text;
begin
  perform 1 from businesses where id = p_business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;

  select * into v_reglages from caisse_reglages where business_id = p_business_id;
  if not found then
    raise exception 'La caisse n''est pas encore initialisée.';
  end if;

  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant de la dépense doit être supérieur à 0.';
  end if;
  if coalesce(trim(p_libelle), '') = '' then
    raise exception 'Le libellé de la dépense est obligatoire.';
  end if;
  if p_source not in ('marge_reelle', 'fonds_roulement') then
    raise exception 'Choisissez où prélever cette dépense.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour cette dépense.';
  end if;

  if p_date is null then
    raise exception 'La date de la dépense est obligatoire.';
  end if;
  if p_date > current_date then
    raise exception 'La date de la dépense ne peut pas être dans le futur.';
  end if;
  if p_date < v_reglages.date_depart then
    raise exception 'Cette date est antérieure à la date de départ de la caisse (%) : ajustez plutôt le solde d''ouverture.', to_char(v_reglages.date_depart, 'DD/MM/YYYY');
  end if;

  select * into v_depense from caisse_depenses where business_id = p_business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_depense;
  end if;

  select coalesce(fonds_roulement, 0), coalesce(marge_disponible, 0) into v_fonds, v_marge_disponible from caisse_soldes where business_id = p_business_id;
  v_ligne := case when p_source = 'marge_reelle' then 'marge_reelle' else 'fonds_roulement' end;
  v_disponible := case when p_source = 'marge_reelle' then v_marge_disponible else v_fonds end;

  if p_montant > v_disponible then
    if p_source = 'marge_reelle' then
      raise exception 'Marge disponible insuffisante : il manque % F.', round(p_montant - v_disponible);
    else
      raise exception 'Fonds de roulement insuffisant : il manque % F.', round(p_montant - v_disponible);
    end if;
  end if;

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, p_date, 'depense', v_ligne, -p_montant, p_libelle, p_cle_idempotence || ':mouvement')
  returning * into v_mouvement;

  insert into caisse_depenses (business_id, date_depense, montant, categorie, libelle, note, source, caisse_mouvement_id, cle_idempotence)
  values (p_business_id, p_date, p_montant, p_categorie, trim(p_libelle), nullif(trim(p_note), ''), p_source, v_mouvement.id, p_cle_idempotence)
  returning * into v_depense;

  return v_depense;
end;
$$;

grant execute on function enregistrer_depense(uuid, numeric, text, text, text, text, date, text) to authenticated;

-- ------------------------------------------------------------
-- 3. ANNULATION — écriture inverse exacte (même ligne, même montant,
-- signe opposé, datée du jour de l'annulation — jamais celui de la
-- dépense d'origine, qui reste un fait daté passé) remettant l'argent
-- sur la ligne d'origine, jamais sur l'autre. Refuse d'annuler deux
-- fois la même dépense (constraint caisse_depenses_annulation_
-- coherente + cette vérification explicite, message plus clair).
-- ------------------------------------------------------------
create or replace function annuler_depense(
  p_depense_id uuid,
  p_motif text,
  p_cle_idempotence text default null
)
returns caisse_depenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_depense caisse_depenses;
  v_annulation caisse_depenses;
  v_mouvement caisse_mouvements;
  v_ligne text;
begin
  select * into v_depense from caisse_depenses where id = p_depense_id for update;
  if not found then
    raise exception 'Dépense introuvable';
  end if;

  perform 1 from businesses where id = v_depense.business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boutique non autorisée pour cette caisse';
  end if;

  if v_depense.sens <> 'sortie' then
    raise exception 'Seule une dépense (pas une annulation) peut être annulée.';
  end if;
  if exists (select 1 from caisse_depenses where depense_annulee_id = p_depense_id) then
    raise exception 'Cette dépense est déjà annulée.';
  end if;
  if coalesce(trim(p_motif), '') = '' then
    raise exception 'Le motif de l''annulation est obligatoire.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour cette annulation.';
  end if;

  select * into v_annulation from caisse_depenses where business_id = v_depense.business_id and cle_idempotence = p_cle_idempotence;
  if found then
    return v_annulation;
  end if;

  v_ligne := case when v_depense.source = 'marge_reelle' then 'marge_reelle' else 'fonds_roulement' end;

  insert into caisse_mouvements (business_id, type, ligne, montant, libelle, cle_idempotence)
  values (v_depense.business_id, 'depense_annulee', v_ligne, v_depense.montant, 'Annulation : ' || v_depense.libelle, p_cle_idempotence || ':mouvement')
  returning * into v_mouvement;

  insert into caisse_depenses (business_id, date_depense, montant, categorie, libelle, note, source, sens, depense_annulee_id, motif_annulation, caisse_mouvement_id, cle_idempotence)
  values (v_depense.business_id, current_date, v_depense.montant, v_depense.categorie, v_depense.libelle, v_depense.note, v_depense.source, 'annulation', v_depense.id, trim(p_motif), v_mouvement.id, p_cle_idempotence)
  returning * into v_annulation;

  return v_annulation;
end;
$$;

grant execute on function annuler_depense(uuid, text, text) to authenticated;
