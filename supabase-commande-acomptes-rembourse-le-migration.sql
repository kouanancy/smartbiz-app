-- ============================================================
-- COMMANDE_ACOMPTES — date de remboursement (rembourse_le)
-- À exécuter une fois dans l'éditeur SQL Supabase, après
-- supabase-commande-acomptes-migration.sql. Rejouable sans risque
-- (alter table ... add column if not exists, create or replace function).
-- ============================================================

-- commande_acomptes.date_versement (date de l'acompte lui-même) existe
-- déjà depuis supabase-commande-acomptes-migration.sql, not null avec
-- valeur par défaut dès la création de la table — tous les acomptes déjà
-- enregistrés l'ont donc déjà, aucune migration nécessaire pour cette
-- date-là (voir app/(app)/commandes/[id]/page.js, qui l'affiche
-- directement).
--
-- En revanche, aucune date de REMBOURSEMENT n'était gardée jusqu'ici : un
-- acompte passait au statut 'rembourse' (toujours via
-- rembourser_acomptes_a_annulation() ci-dessous, déclenché à l'annulation
-- de la commande) sans qu'aucune colonne ne retienne quand. Ajoutée ici,
-- seulement renseignée à partir de maintenant : les acomptes déjà
-- remboursés avant cette migration restent à rembourse_le = null — leur
-- ligne affiche alors seulement « Remboursé » sans date (voir
-- app/(app)/commandes/[id]/page.js), jamais une date inventée.
alter table commande_acomptes add column if not exists rembourse_le timestamptz;

create or replace function rembourser_acomptes_a_annulation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'annulee' and old.statut is distinct from 'annulee' then
    update commande_acomptes
      set statut = 'rembourse', rembourse_le = now()
      where commande_id = new.id
        and statut = 'verse';
  end if;
  return new;
end;
$$;
