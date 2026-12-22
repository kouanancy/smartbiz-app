-- ============================================================
-- CHOIX DE L'ORIGINE D'UN PAIEMENT FOURNISSEUR — l'utilisateur choisit,
-- au moment du paiement (marchandise ou frais annexes), la ligne de
-- caisse à débiter en priorité : Fonds de roulement (par défaut, comme
-- avant) ou Marge disponible. À exécuter une fois dans l'éditeur SQL
-- Supabase, après supabase-caisse-migration.sql, supabase-commandes-
-- fournisseurs-migration.sql ET supabase-commande-fournisseur-frais-
-- migration.sql (dont elle référence la table commande_fournisseur_
-- frais pour verrouiller un frais payé immédiatement, voir plus bas).
-- Rejouable sans risque.
--
-- Pourquoi le dernier paiement a pu être refusé avec un message peu
-- clair (« montant non disponible ») avant cette migration : l'ancien
-- enregistrer_sortie_achat() prenait TOUJOURS la sortie en priorité
-- sur le fonds de roulement ; un complément depuis la marge disponible
-- n'était qu'une option que l'écran de paiement proposait elle-même
-- (p_prelevement_marge), calculée uniquement comme "ce qu'il manque
-- au fonds de roulement". Quand ce manque dépassait la marge
-- disponible, l'écran affichait quand même son message habituel
-- (« Fonds de roulement insuffisant : il manque X. Prélever ce
-- montant sur la marge disponible (Y disponible) ? ») mais désactivait
-- simplement le bouton « Prélever » sans jamais dire explicitement que
-- la marge elle-même était insuffisante pour couvrir ce manque — un
-- paiement dont le montant dépassait fonds de roulement + marge
-- disponible réunis se traduisait donc par un bouton grisé et un
-- message incomplet, lu comme « montant non disponible » faute
-- d'explication. Cette migration remplace ce mécanisme à sens unique
-- par un choix explicite d'origine avec, dans les deux sens, un
-- message de refus qui nomme exactement ce qui manque.
--
-- enregistrer_sortie_achat()/enregistrer_paiement_fournisseur() :
-- signatures changées (p_prelevement_marge remplacé par p_origine et
-- p_date ajoutés ; enregistrer_paiement_fournisseur reçoit aussi
-- p_commande_fournisseur_frais_id, facultatif, pour verrouiller le
-- frais annexe précis réglé par un paiement « Payer maintenant ») --
-- les anciennes signatures sont explicitement
-- supprimées ci-dessous pour qu'aucune des deux versions ne coexiste
-- (PostgREST refuserait sinon tout appel ambigu).
-- ============================================================

drop function if exists enregistrer_sortie_achat(uuid, numeric, numeric, text, text, text);
drop function if exists enregistrer_paiement_fournisseur(uuid, numeric, text, text, numeric, text, text);

-- ------------------------------------------------------------
-- p_origine : 'fonds_roulement' (par défaut) ou 'marge_disponible'.
-- La ligne CHOISIE est débitée en priorité ; si son solde ne suffit
-- pas mais que l'AUTRE ligne (fonds de roulement et marge disponible
-- réunis) suffit, le manque est automatiquement transféré depuis
-- l'autre ligne vers la ligne choisie (même mécanisme de transfert
-- tracé que l'ancien p_prelevement_marge, dans les deux sens
-- désormais) avant la sortie elle-même -- jamais de caisse négative.
-- Si les deux lignes réunies ne suffisent pas, rien n'est écrit et le
-- montant exact qui manque AU TOTAL est renvoyé dans le message.
-- p_date : toujours le jour par défaut, mais acceptée dans le passé
-- (paiement déjà effectué) ; jamais dans le futur, jamais avant la
-- date de départ de la caisse (voir caisse_reglages.date_depart).
-- ------------------------------------------------------------
create or replace function enregistrer_sortie_achat(
  p_business_id uuid,
  p_montant numeric,
  p_origine text default 'fonds_roulement',
  p_date date default current_date,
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
  v_reglages caisse_reglages;
  v_fonds numeric;
  v_marge_disponible numeric;
  v_ligne_principale text;
  v_ligne_secondaire text;
  v_solde_principal numeric;
  v_solde_secondaire numeric;
  v_complement numeric;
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
    raise exception 'Le montant de la sortie doit être supérieur à 0.';
  end if;
  if p_origine not in ('fonds_roulement', 'marge_disponible') then
    raise exception 'Choisissez où prélever cette sortie.';
  end if;
  if p_cle_idempotence is null or trim(p_cle_idempotence) = '' then
    raise exception 'Clé d''idempotence manquante pour cette sortie.';
  end if;

  if p_date is null then
    raise exception 'La date du paiement est obligatoire.';
  end if;
  if p_date > current_date then
    raise exception 'La date du paiement ne peut pas être dans le futur.';
  end if;
  if p_date < v_reglages.date_depart then
    raise exception 'Cette date est antérieure à la date de départ de la caisse (%) : ajustez le solde d''ouverture ou utilisez un apport de fonds.', to_char(v_reglages.date_depart, 'DD/MM/YYYY');
  end if;

  select * into v_mouvement from caisse_mouvements where business_id = p_business_id and cle_idempotence = p_cle_idempotence || ':sortie';
  if found then
    return v_mouvement;
  end if;

  select coalesce(fonds_roulement, 0), coalesce(marge_disponible, 0) into v_fonds, v_marge_disponible from caisse_soldes where business_id = p_business_id;

  if p_origine = 'marge_disponible' then
    v_ligne_principale := 'marge_reelle';
    v_ligne_secondaire := 'fonds_roulement';
    v_solde_principal := v_marge_disponible;
    v_solde_secondaire := v_fonds;
  else
    v_ligne_principale := 'fonds_roulement';
    v_ligne_secondaire := 'marge_reelle';
    v_solde_principal := v_fonds;
    v_solde_secondaire := v_marge_disponible;
  end if;

  if p_montant <= v_solde_principal then
    v_complement := 0;
  elsif p_montant <= v_solde_principal + v_solde_secondaire then
    v_complement := p_montant - v_solde_principal;
  else
    raise exception 'Fonds de roulement et marge disponible insuffisants pour ce paiement : il manque % F au total.', round(p_montant - v_solde_principal - v_solde_secondaire);
  end if;

  if v_complement > 0 then
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, p_date, 'transfert_marge_achats', v_ligne_secondaire, -v_complement, coalesce(p_libelle, 'Transfert vers ' || p_reference), p_cle_idempotence || ':transfert_depuis');
    insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
    values (p_business_id, p_date, 'transfert_marge_achats', v_ligne_principale, v_complement, coalesce(p_libelle, 'Transfert vers ' || p_reference), p_cle_idempotence || ':transfert_vers');
  end if;

  insert into caisse_mouvements (business_id, date_mouvement, type, ligne, montant, libelle, cle_idempotence)
  values (p_business_id, p_date, 'sortie_achat', v_ligne_principale, -p_montant, coalesce(p_libelle, p_reference), p_cle_idempotence || ':sortie')
  returning * into v_mouvement;

  return v_mouvement;
end;
$$;

grant execute on function enregistrer_sortie_achat(uuid, numeric, text, date, text, text, text) to authenticated;

create or replace function enregistrer_paiement_fournisseur(
  p_commande_fournisseur_id uuid,
  p_montant numeric,
  p_mode_paiement text,
  p_type_paiement text,
  p_origine text default 'fonds_roulement',
  p_date date default current_date,
  p_note text default null,
  p_cle_idempotence text default null,
  p_commande_fournisseur_frais_id uuid default null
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
    coalesce(p_origine, 'fonds_roulement'),
    coalesce(p_date, current_date),
    v_commande.numero,
    coalesce(p_note, 'Paiement fournisseur ' || v_commande.numero),
    p_cle_idempotence
  );

  insert into commande_fournisseur_paiements (commande_fournisseur_id, business_id, montant, mode_paiement, type_paiement, sens, date_paiement, note, cle_idempotence)
  values (p_commande_fournisseur_id, v_commande.business_id, p_montant, p_mode_paiement, p_type_paiement, 'sortie', coalesce(p_date, current_date), nullif(trim(p_note), ''), p_cle_idempotence)
  returning * into v_paiement;

  -- "Payer maintenant" sur un frais annexe (voir supabase-commande-
  -- fournisseur-frais-migration.sql) : une fois ce paiement réellement
  -- enregistré, le frais précis qu'il règle est verrouillé (paye_
  -- immediatement), jamais avant -- si le paiement échoue plus haut,
  -- le frais reste un frais normal, non verrouillé, à régler plus
  -- tard par un paiement ordinaire. Mise à jour directe (pas via
  -- l'app) : seule cette fonction SECURITY DEFINER peut faire passer
  -- paye_immediatement à vrai.
  if p_commande_fournisseur_frais_id is not null and p_type_paiement = 'frais_annexes' then
    update commande_fournisseur_frais
      set paye_immediatement = true
      where id = p_commande_fournisseur_frais_id and commande_fournisseur_id = p_commande_fournisseur_id;
  end if;

  return v_paiement;
end;
$$;

grant execute on function enregistrer_paiement_fournisseur(uuid, numeric, text, text, text, date, text, text, uuid) to authenticated;

-- ------------------------------------------------------------
-- Le journal de caisse affiche déjà la ligne touchée (fonds_roulement/
-- marge_reelle) sur chaque mouvement -- c'est précisément ce que
-- choisit désormais p_origine : aucune colonne ni aucun changement
-- supplémentaire n'est nécessaire pour que "l'origine de chaque
-- paiement" apparaisse dans le journal (voir app/(app)/tresorerie/
-- caisse/page.js, colonne "Ligne touchée").
-- ------------------------------------------------------------
