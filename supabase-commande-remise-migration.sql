-- ============================================================
-- REMISE sur une commande (Nouvelle commande + détail de la commande)
-- À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-caisse-migration.sql et supabase-retours-migration.sql.
-- Rejouable sans risque (add column if not exists, create or replace
-- function). Les commandes existantes restent à remise_montant = 0, sans
-- aucune autre donnée modifiée.
-- ============================================================

-- 1. Colonnes additives sur commandes.
--
-- remise_type/remise_valeur sont purement déclaratifs (affichage —
-- "Remise (−10 %)" ou juste "Remise" pour un montant direct) : AUCUN
-- calcul ne les relit jamais, seul remise_montant (déjà converti en F
-- CFA, arrondi au franc) est utilisé par la caisse, la dîme, les retours
-- et le CA. remise_type est nul pour une commande sans remise (jamais
-- 'montant' par défaut) — remise_montant = 0 est à lui seul le signal
-- "aucune remise", testé partout ailleurs par simple comparaison à 0.
alter table commandes add column if not exists remise_type text check (remise_type in ('pourcentage', 'montant'));
alter table commandes add column if not exists remise_valeur numeric;
alter table commandes add column if not exists remise_montant numeric not null default 0;

-- 2. Contrainte : remise_montant >= 0, et strictement inférieure à la
-- marge BRUTE (commandes.marge, calculée par Doka avant remise, cadeaux
-- offerts déjà déduits — jamais la marge nette, qui dépendrait de
-- remise_montant lui-même) dès qu'elle est non nulle. "remise_montant = 0
-- OR remise_montant < marge" plutôt que juste "< marge" : une commande
-- sans aucune remise doit toujours rester valide, y compris à marge
-- nulle ou négative (ex. article vendu au prix coûtant, ou cadeaux dont
-- le coût dépasse la marge des articles vendus) — seule une remise
-- RÉELLEMENT saisie doit respecter la borne.
--
-- Revérifiée par Postgres à CHAQUE update de la ligne, pas seulement à la
-- saisie de la remise elle-même : modifier les articles d'une commande
-- (app/(app)/commandes/[id]/modifier/page.js) qui réduit sa marge en
-- dessous d'une remise déjà enregistrée est donc refusé par la base,
-- en plus du contrôle proactif côté écran (même message d'alerte, voir
-- lib/commandeRemise.js).
alter table commandes drop constraint if exists commandes_remise_montant_check;
alter table commandes add constraint commandes_remise_montant_check
  check (remise_montant >= 0 and (remise_montant = 0 or remise_montant < marge));

comment on column commandes.remise_type is 'pourcentage | montant | null (aucune remise) — purement déclaratif, jamais relu par un calcul.';
comment on column commandes.remise_valeur is 'Valeur saisie telle quelle (ex. 10 pour 10 %, ou 2000 pour 2000 F) — affichage uniquement.';
comment on column commandes.remise_montant is 'Remise convertie en F CFA, arrondie au franc — seule valeur utilisée par la caisse, la dîme, les retours et le CA.';

-- Aucun contrôle "boutique en ligne" à ajouter ici : toute commande
-- source = 'boutique_en_ligne' est déjà intégralement verrouillée en
-- écriture par trg_verrouiller_commande_boutique_en_ligne (supabase-
-- boutique-en-ligne-migration.sql), qui refuse déjà toute UPDATE
-- 'authenticated' sur une telle ligne, remise comprise.

-- ------------------------------------------------------------
-- 3. CAISSE — marge nette de la remise à la livraison (fonds de
-- roulement et acomptes en attente inchangés), dîme calculée sur cette
-- marge nette. Seule modification apportée à caisse_sur_commande_livraison() ;
-- la fonction reste sinon identique à supabase-caisse-migration.sql.
-- ------------------------------------------------------------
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
  v_marge_nette numeric;
begin
  if new.statut <> 'livree' or old.statut = 'livree' then
    return new;
  end if;
  if not caisse_active(new.business_id, current_date) then
    return new;
  end if;

  v_marge_nette := new.marge - coalesce(new.remise_montant, 0);

  select coalesce(sum(cl.quantite * (cl.prix_achat + coalesce(cl.frais_annexes, 0))), 0)
    into v_cout_revient
    from commande_lignes cl
    where cl.commande_id = new.id;

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
  values (new.business_id, current_date, 'livraison', 'fonds_roulement', v_cout_revient, 'Livraison ' || new.numero, new.id, 'livraison:' || new.id || ':fonds');

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
  values (new.business_id, current_date, 'livraison', 'marge_reelle', v_marge_nette, 'Livraison ' || new.numero, new.id, 'livraison:' || new.id || ':marge');

  select coalesce(sum(montant), 0) into v_deja_en_attente
    from caisse_mouvements
    where commande_id = new.id and ligne = 'acomptes_attente';

  if v_deja_en_attente <> 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
    values (new.business_id, current_date, 'livraison_solde_acompte', 'acomptes_attente', -v_deja_en_attente, 'Livraison ' || new.numero || ' : acompte réparti', new.id, 'livraison:' || new.id || ':acomptes');
  end if;

  select * into v_reglages from caisse_reglages where business_id = new.business_id;
  if v_reglages.dime_active and v_marge_nette > 0 then
    v_dime := ceil((v_reglages.taux_dime * v_marge_nette) / 5.0) * 5;
    if v_dime > 0 then
      insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
      values (new.business_id, current_date, 'dime_commande', 'dime_a_verser', v_dime, 'Dîme sur ' || new.numero, new.id, 'livraison:' || new.id || ':dime');
    end if;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------
-- 4. "Payé en totalité" à la création/l'annulation : le montant reçu
-- d'avance est net de la remise (c'est réellement ce que la cliente a
-- payé) — seule différence avec supabase-caisse-migration.sql, qui
-- utilisait new.ca brut. Sans effet sur le solde final (cette ligne est
-- de toute façon intégralement reprise à la livraison via v_deja_en_attente
-- ci-dessus, quelle que soit la valeur enregistrée ici), seulement sur
-- l'exactitude de "Acomptes en attente" pendant que la commande est
-- encore en attente de livraison.
create or replace function caisse_sur_commande_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.paye_totalite and caisse_active(new.business_id, current_date) then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, commande_id, cle_idempotence)
    values (new.business_id, current_date, 'paye_totalite_recu', 'acomptes_attente', new.ca - coalesce(new.remise_montant, 0), 'Commande payée en totalité à l''avance', new.id, 'paye_totalite_recu:' || new.id);
  end if;
  return new;
end;
$$;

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
    values (new.business_id, current_date, 'paye_totalite_rembourse', 'acomptes_attente', -(new.ca - coalesce(new.remise_montant, 0)), 'Commande payée en totalité à l''avance, annulée', new.id, 'paye_totalite_rembourse:' || new.id);
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 5. RETOURS — remboursement au prix réellement payé (remise répartie
-- au prorata des articles), jamais plus que ce qui a été payé sur les
-- articles de cette commande.
--
-- caisse_sur_retour() (supabase-caisse-migration.sql) n'a besoin d'AUCUNE
-- modification pour ses écritures de fonds de roulement/marge réelle :
-- elles dérivent déjà de "retours.montant"/"retours.marge", déjà nets de
-- remise (calculés ci-dessous par enregistrer_retour()). Son seul recalcul
-- de dîme, en revanche, comparait jusqu'ici la marge BRUTE de la commande
-- (commandes.marge) aux retours déjà NETS de remise — un retour à 100 %
-- d'une commande remisée ne ramenait donc plus la dîme à 0 (l'écart
-- correspondait exactement à la remise). Corrigé ici en repartant de la
-- marge NETTE (commandes.marge - commandes.remise_montant), seule base
-- cohérente avec les retours déjà nets.
-- ------------------------------------------------------------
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
    select (v_commande.marge - coalesce(v_commande.remise_montant, 0)) - coalesce(sum(r.marge), 0) into v_marge_nette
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

create or replace function enregistrer_retour(
  p_commande_ligne_id uuid,
  p_quantite integer,
  p_mode_remboursement text,
  p_motif text default null
)
returns retours
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ligne commande_lignes;
  v_commande commandes;
  v_deja_retourne integer;
  v_retournable integer;
  v_prix_unitaire numeric;
  v_marge_unitaire numeric;
  v_montant_brut numeric;
  v_cout numeric;
  v_ratio_net numeric;
  v_montant_net numeric;
  v_deja_rembourse numeric;
  v_plafond numeric;
  v_montant numeric;
  v_marge numeric;
  v_retour retours;
begin
  if p_quantite is null or p_quantite <= 0 then
    raise exception 'La quantité à retourner doit être supérieure à 0.';
  end if;
  if p_mode_remboursement not in ('especes', 'mobile_money') then
    raise exception 'Mode de remboursement invalide.';
  end if;

  select * into v_ligne from commande_lignes where id = p_commande_ligne_id for update;
  if not found then
    raise exception 'Ligne de commande introuvable.';
  end if;

  select * into v_commande from commandes where id = v_ligne.commande_id for update;
  if not found then
    raise exception 'Commande introuvable.';
  end if;

  if not exists (select 1 from businesses where id = v_commande.business_id and owner_id = auth.uid()) then
    raise exception 'Boutique non autorisée pour cette commande.';
  end if;

  if v_commande.statut <> 'livree' then
    raise exception 'Seule une commande livrée peut faire l''objet d''un retour.';
  end if;

  if v_ligne.offert then
    raise exception 'Un article offert ne peut pas être retourné.';
  end if;

  select coalesce(sum(rl.quantite), 0) into v_deja_retourne
    from retour_lignes rl
    where rl.commande_ligne_id = p_commande_ligne_id;

  v_retournable := v_ligne.quantite - v_deja_retourne;
  if p_quantite > v_retournable then
    raise exception 'Quantité à retourner (%) supérieure à la quantité encore retournable (%).', p_quantite, v_retournable;
  end if;

  v_prix_unitaire := v_ligne.prix_vente;
  v_marge_unitaire := v_ligne.prix_vente - v_ligne.prix_achat - coalesce(v_ligne.frais_annexes, 0);
  v_montant_brut := v_prix_unitaire * p_quantite;
  v_cout := (v_ligne.prix_achat + coalesce(v_ligne.frais_annexes, 0)) * p_quantite;

  -- Remise répartie au prorata des articles (jamais sur les frais de
  -- livraison, jamais retournables) : le prix réellement payé pour CET
  -- article est son prix catalogue réduit dans la même proportion que la
  -- commande entière (ca - remise_montant) / ca. Figé au moment du
  -- retour, jamais recalculé plus tard pour un retour déjà enregistré :
  -- la remise elle-même ne peut plus changer une fois la commande livrée
  -- (verrouillée côté écran, voir app/(app)/commandes/[id]/page.js).
  if coalesce(v_commande.remise_montant, 0) > 0 and v_commande.ca > 0 then
    v_ratio_net := (v_commande.ca - v_commande.remise_montant) / v_commande.ca;
  else
    v_ratio_net := 1;
  end if;
  v_montant_net := round(v_montant_brut * v_ratio_net);

  -- Jamais plus que ce qui a réellement été payé sur les articles de
  -- cette commande (ca - remise_montant), tous retours déjà enregistrés
  -- compris — filet de sécurité contre un cumul d'arrondis sur plusieurs
  -- retours partiels successifs, qui ne mord en pratique que sur le tout
  -- dernier retour possible d'une commande presque entièrement retournée.
  select coalesce(sum(montant), 0) into v_deja_rembourse from retours where commande_id = v_commande.id;
  v_plafond := greatest(0, (v_commande.ca - coalesce(v_commande.remise_montant, 0)) - v_deja_rembourse);
  v_montant := least(v_montant_net, v_plafond);
  v_marge := v_montant - v_cout;

  update articles set stock = stock + p_quantite where id = v_ligne.article_id;

  insert into retours (business_id, commande_id, montant, marge, mode_remboursement, motif)
  values (v_commande.business_id, v_commande.id, v_montant, v_marge, p_mode_remboursement, nullif(trim(p_motif), ''))
  returning * into v_retour;

  insert into retour_lignes (retour_id, commande_ligne_id, article_id, quantite, prix_unitaire, marge_unitaire, montant)
  values (
    v_retour.id, p_commande_ligne_id, v_ligne.article_id, p_quantite,
    case when p_quantite > 0 then round(v_montant::numeric / p_quantite) else v_prix_unitaire end,
    case when p_quantite > 0 then round(v_marge::numeric / p_quantite) else v_marge_unitaire end,
    v_montant
  );

  return v_retour;
end;
$$;
