-- ============================================================
-- FRAIS ANNEXES MULTIPLES SUR UNE COMMANDE FOURNISSEUR — plusieurs
-- frais (transport, dédouanement...), à des dates différentes, en
-- remplacement du champ unique commandes_fournisseurs.frais_annexes_
-- prevus. À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-commandes-fournisseurs-migration.sql (dont elle reprend
-- valider_reception()/annuler_reception()/commande_fournisseur_total()
-- à l'identique, sauf les points listés plus bas) et supabase-caisse-
-- migration.sql. Rejouable sans risque (create table if not exists,
-- create or replace function, drop trigger/policy if exists avant
-- chaque create) SAUF la reprise ponctuelle de la section 3, protégée
-- par une clause "where not exists" : rejouer la migration entière ne
-- duplique donc jamais les lignes "Frais prévus" déjà reprises.
-- Comme le reste du module Achats, soumis à module_achats_actif côté
-- app uniquement, aucune vérification séparée côté base.
-- L'ancienne colonne commandes_fournisseurs.frais_annexes_prevus
-- N'EST PAS supprimée (aucune perte de donnée) mais n'est plus jamais
-- écrite par l'app après cette migration : elle reste un instantané
-- historique de ce qui avait été saisi avant l'existence de cette
-- table.
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLE DES FRAIS — un frais par ligne, montant toujours positif
-- (saisie normale, voir le formulaire "Ajouter des frais
-- supplémentaires") ; une correction d'un frais déjà verrouillé passe
-- par une ÉCRITURE INVERSE, pas par une modification en place (comme
-- caisse_mouvements/commande_fournisseur_paiements) — la contrainte
-- ci-dessous autorise un montant négatif pour cet unique usage, aucun
-- écran de saisie normal n'en propose.
-- "montant_reparti" (0..montant) est la part déjà consommée par une ou
-- plusieurs réceptions validées (voir valider_reception() plus bas) ;
-- "paye_immediatement" marque un frais payé dès sa création (case
-- "Payer maintenant" du formulaire d'ajout) -- dans les deux cas, le
-- frais devient verrouillé (voir le trigger de verrouillage plus bas)
-- car sa valeur a déjà un effet réel ailleurs (paiement déjà
-- enregistré, ou coût déjà reporté sur le stock à la réception) que
-- modifier ce frais romprait silencieusement.
-- "cree_automatiquement" marque un frais "Ajustement" posé par
-- valider_reception() elle-même quand une réception consomme plus de
-- frais que ce qui restait à répartir (voir plus bas) -- jamais créé
-- depuis le formulaire d'ajout.
-- ------------------------------------------------------------
create table if not exists commande_fournisseur_frais (
  id uuid primary key default gen_random_uuid(),
  commande_fournisseur_id uuid not null references commandes_fournisseurs(id) on delete cascade,
  date_frais date not null default current_date,
  libelle text not null check (trim(libelle) <> ''),
  montant numeric not null check (montant <> 0),
  montant_origine numeric,
  devise text,
  taux_change numeric,
  montant_reparti numeric not null default 0,
  paye_immediatement boolean not null default false,
  cree_automatiquement boolean not null default false,
  created_at timestamptz not null default now(),
  constraint commande_fournisseur_frais_reparti_coherent check (montant_reparti >= 0 and montant_reparti <= montant)
);

create index if not exists commande_fournisseur_frais_commande_idx on commande_fournisseur_frais (commande_fournisseur_id, date_frais, created_at);

alter table commande_fournisseur_frais enable row level security;
drop policy if exists "Accès limité à sa boutique" on commande_fournisseur_frais;
create policy "Accès limité à sa boutique" on commande_fournisseur_frais for all
  using (commande_fournisseur_id in (
    select id from commandes_fournisseurs where business_id in (
      select id from businesses where owner_id = auth.uid()
    )
  ));

-- Verrouillage : ajout impossible si la commande est reçue ou annulée
-- (point 3 de la demande) ; modification/suppression directes
-- impossibles si le frais est verrouillé (montant_reparti > 0 ou
-- paye_immediatement) OU si la commande est reçue/annulée ;
-- montant_reparti/paye_immediatement/cree_automatiquement restent
-- hors de portée d'une mise à jour directe par 'authenticated' (seules
-- enregistrer_paiement_fournisseur()/valider_reception()/annuler_
-- reception(), toutes SECURITY DEFINER, les font évoluer).
create or replace function verrouiller_commande_fournisseur_frais()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_statut text;
begin
  select statut into v_statut from commandes_fournisseurs where id = coalesce(new.commande_fournisseur_id, old.commande_fournisseur_id);

  if current_user = 'authenticated' then
    if v_statut in ('recue', 'annulee') then
      raise exception 'Une commande fournisseur reçue ou annulée n''accepte plus de frais annexes.';
    end if;
    if tg_op in ('UPDATE', 'DELETE') and (old.montant_reparti > 0 or old.paye_immediatement) then
      raise exception 'Ce frais est verrouillé (déjà payé ou déjà utilisé par une réception) : corrigez-le par une écriture inverse.';
    end if;
    if tg_op = 'UPDATE' then
      new.montant_reparti := old.montant_reparti;
      new.paye_immediatement := old.paye_immediatement;
      new.cree_automatiquement := old.cree_automatiquement;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_commande_fournisseur_frais on commande_fournisseur_frais;
create trigger trg_verrouiller_commande_fournisseur_frais
  before insert or update or delete on commande_fournisseur_frais
  for each row
  execute function verrouiller_commande_fournisseur_frais();

-- ------------------------------------------------------------
-- 2. LEDGER DE RÉPARTITION — une ligne par (réception, frais) sur
-- laquelle cette réception a prélevé un montant ; sert uniquement à
-- ce qu'annuler_reception() sache exactement quoi reverser, jamais
-- affiché tel quel à l'écran (bookkeeping interne, comme reception_
-- lignes.stock_avant/stock_apres pour le stock). Jamais écrite
-- directement par l'app : uniquement par valider_reception()/annuler_
-- reception() plus bas.
-- ------------------------------------------------------------
create table if not exists reception_frais_repartitions (
  id uuid primary key default gen_random_uuid(),
  reception_id uuid not null references receptions(id) on delete cascade,
  commande_fournisseur_frais_id uuid not null references commande_fournisseur_frais(id) on delete cascade,
  montant numeric not null check (montant > 0),
  created_at timestamptz not null default now()
);

create index if not exists reception_frais_repartitions_reception_idx on reception_frais_repartitions (reception_id);
create index if not exists reception_frais_repartitions_frais_idx on reception_frais_repartitions (commande_fournisseur_frais_id);

alter table reception_frais_repartitions enable row level security;
drop policy if exists "Lecture limitée à sa boutique" on reception_frais_repartitions;
create policy "Lecture limitée à sa boutique" on reception_frais_repartitions for select
  using (reception_id in (
    select id from receptions where business_id in (select id from businesses where owner_id = auth.uid())
  ));

create or replace function verrouiller_reception_frais_repartition()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    raise exception 'Cette répartition est posée uniquement par la validation ou l''annulation d''une réception.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verrouiller_reception_frais_repartition_insert on reception_frais_repartitions;
create trigger trg_verrouiller_reception_frais_repartition_insert
  before insert on reception_frais_repartitions
  for each row
  execute function verrouiller_reception_frais_repartition();

drop trigger if exists trg_verrouiller_reception_frais_repartition_update on reception_frais_repartitions;
create trigger trg_verrouiller_reception_frais_repartition_update
  before update on reception_frais_repartitions
  for each row
  execute function verrouiller_reception_frais_repartition();

drop trigger if exists trg_verrouiller_reception_frais_repartition_delete on reception_frais_repartitions;
create trigger trg_verrouiller_reception_frais_repartition_delete
  before delete on reception_frais_repartitions
  for each row
  execute function verrouiller_reception_frais_repartition();

-- ------------------------------------------------------------
-- 3. REPRISE PONCTUELLE — chaque frais_annexes_prevus > 0 existant
-- devient un premier frais "Frais prévus", daté de la commande.
-- montant_reparti ne peut pas être reconstitué avec certitude pour
-- l'historique (l'ancien champ n'a jamais été relié à ce que les
-- réceptions distribuaient réellement) : repris intégralement comme
-- consommé si la commande est déjà 'recue' (elle n'est de toute façon
-- plus modifiable), laissé à 0 sinon. "where not exists" rend cette
-- reprise sûre à rejouer.
-- ------------------------------------------------------------
insert into commande_fournisseur_frais (commande_fournisseur_id, date_frais, libelle, montant, montant_reparti)
select cf.id, cf.date_commande, 'Frais prévus', cf.frais_annexes_prevus,
  case when cf.statut = 'recue' then cf.frais_annexes_prevus else 0 end
from commandes_fournisseurs cf
where cf.frais_annexes_prevus > 0
  and not exists (select 1 from commande_fournisseur_frais f where f.commande_fournisseur_id = cf.id);

-- ------------------------------------------------------------
-- 4. TOTAUX — commande_fournisseur_total() somme désormais les frais
-- réels de cette table plutôt que l'ancienne colonne unique ;
-- commande_fournisseur_paye_net() ne change pas. Nouvelle fonction
-- commande_fournisseur_frais_restant() : ce qui reste à répartir
-- (total des frais - déjà réparti), utilisée pour pré-remplir le
-- champ "frais annexes réels" d'une réception créée depuis cette
-- commande (voir app/(app)/achats/nouvelle/page.js).
-- ------------------------------------------------------------
create or replace function commande_fournisseur_total(p_commande_fournisseur_id uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce(sum(quantite_commandee * cout_unitaire_prevu), 0) + coalesce((select sum(montant) from commande_fournisseur_frais where commande_fournisseur_id = p_commande_fournisseur_id), 0)
  from commande_fournisseur_lignes
  where commande_fournisseur_id = p_commande_fournisseur_id;
$$;

create or replace function commande_fournisseur_frais_restant(p_commande_fournisseur_id uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select greatest(0, coalesce(sum(montant - montant_reparti), 0))
  from commande_fournisseur_frais
  where commande_fournisseur_id = p_commande_fournisseur_id;
$$;

-- ------------------------------------------------------------
-- 5. valider_reception() — reprise à l'identique de supabase-
-- commandes-fournisseurs-migration.sql (numérotation, coût moyen
-- pondéré, frais groupés/au prorata, statut de la commande
-- fournisseur...), à une seule différence : le total des frais
-- réellement répartis par CETTE réception (v_total_frais_reception,
-- cumul de v_part déjà calculé par la boucle existante, inchangée) est
-- reporté sur les frais de la commande fournisseur liée, du plus
-- ancien au plus récent (date_frais, created_at), chacun jusqu'à sa
-- propre capacité restante (montant - montant_reparti). Si le total
-- dépasse ce que tous les frais existants peuvent encore absorber, un
-- frais "Ajustement frais à la réception" est créé pour l'excédent,
-- déjà entièrement réparti : la somme des frais de la commande
-- augmente alors pour refléter ce qui a réellement été engagé, sans
-- jamais dépasser la capacité d'un frais existant déjà verrouillé
-- ailleurs. Rien de tout cela ne s'exécute si la réception n'est liée
-- à aucune commande fournisseur (v_commande_fournisseur_id est null).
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
  v_total_frais_reception numeric := 0;
  v_part numeric;
  v_nb_lignes integer;
  v_rang integer := 0;
  v_commande_fournisseur_id uuid;
  v_total_commandee integer;
  v_total_recue integer;
  v_statut_cf text;
  v_frais record;
  v_restant numeric;
  v_prise numeric;
  v_nouveau_frais_id uuid;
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

    v_total_frais_reception := v_total_frais_reception + v_part;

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

    v_restant := v_total_frais_reception;
    if v_restant > 0 then
      for v_frais in
        select * from commande_fournisseur_frais
        where commande_fournisseur_id = v_commande_fournisseur_id and montant_reparti < montant
        order by date_frais asc, created_at asc
        for update
      loop
        exit when v_restant <= 0;
        v_prise := least(v_frais.montant - v_frais.montant_reparti, v_restant);
        if v_prise > 0 then
          update commande_fournisseur_frais set montant_reparti = montant_reparti + v_prise where id = v_frais.id;
          insert into reception_frais_repartitions (reception_id, commande_fournisseur_frais_id, montant)
            values (p_reception_id, v_frais.id, v_prise);
          v_restant := v_restant - v_prise;
        end if;
      end loop;

      if v_restant > 0 then
        insert into commande_fournisseur_frais (commande_fournisseur_id, date_frais, libelle, montant, montant_reparti, cree_automatiquement)
          values (v_commande_fournisseur_id, v_reception.date_reception, 'Ajustement frais à la réception', v_restant, v_restant, true)
          returning id into v_nouveau_frais_id;
        insert into reception_frais_repartitions (reception_id, commande_fournisseur_frais_id, montant)
          values (p_reception_id, v_nouveau_frais_id, v_restant);
      end if;
    end if;
  end if;

  return v_reception;
end;
$$;

grant execute on function valider_reception(uuid) to authenticated;

-- ------------------------------------------------------------
-- 6. annuler_reception() — reprise à l'identique, à deux différences :
-- a) le contrôle "plus récente pour un de ses articles" est étendu aux
--    frais : si une réception validée APRÈS celle-ci a aussi réparti
--    sur un même frais, impossible de l'annuler sans d'abord annuler
--    cette réception plus récente (même principe que pour le stock) ;
-- b) chaque répartition de cette réception est reversée (montant_
--    reparti -= montant réparti) puis supprimée du ledger ; un frais
--    "Ajustement" (cree_automatiquement) entièrement reversé par cette
--    annulation (plus aucune répartition dessus) est lui-même
--    supprimé, puisqu'il n'existait que pour représenter l'excédent de
--    cette réception précise.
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
  v_repartition record;
  v_derniere_repartition_reception_id uuid;
  v_reparties_restantes integer;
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

  for v_repartition in
    select frr.*, cff.date_frais
    from reception_frais_repartitions frr
    join commande_fournisseur_frais cff on cff.id = frr.commande_fournisseur_frais_id
    where frr.reception_id = p_reception_id
  loop
    select frr2.reception_id into v_derniere_repartition_reception_id
    from reception_frais_repartitions frr2
    join receptions r2 on r2.id = frr2.reception_id
    where frr2.commande_fournisseur_frais_id = v_repartition.commande_fournisseur_frais_id and r2.statut = 'validee'
    order by r2.validated_at desc, r2.created_at desc
    limit 1;

    if v_derniere_repartition_reception_id is distinct from p_reception_id then
      raise exception 'Cette réception n''est plus la plus récente à avoir réparti un de ses frais annexes : corrigez par une nouvelle réception.';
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

  for v_repartition in select * from reception_frais_repartitions where reception_id = p_reception_id loop
    update commande_fournisseur_frais
      set montant_reparti = montant_reparti - v_repartition.montant
      where id = v_repartition.commande_fournisseur_frais_id;
  end loop;

  delete from reception_frais_repartitions where reception_id = p_reception_id;

  delete from commande_fournisseur_frais
  where commande_fournisseur_id = v_reception.commande_fournisseur_id
    and cree_automatiquement
    and montant_reparti = 0
    and not exists (select 1 from reception_frais_repartitions where commande_fournisseur_frais_id = commande_fournisseur_frais.id);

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
