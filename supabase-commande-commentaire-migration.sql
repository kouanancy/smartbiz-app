-- ============================================================
-- COMMENTAIRE sur une commande (Nouvelle commande + détail de la commande)
-- À exécuter une fois dans l'éditeur SQL Supabase. Rejouable sans risque
-- (add column if not exists, drop constraint if exists avant chaque
-- create). Les commandes existantes restent sans commentaire (commentaire
-- = null, commentaire_visible = false), sans aucune autre donnée
-- modifiée.
-- ============================================================

-- 1. Colonnes additives sur commandes.
--
-- commentaire : note libre facultative (300 caractères maximum, voir la
-- contrainte ci-dessous), jamais interprétée comme du HTML côté écran
-- (toujours affichée en texte brut échappé par React). commentaire_visible
-- décide SEULE si elle apparaît sur la confirmation/l'aperçu/le PDF — un
-- commentaire non vide avec commentaire_visible = false reste une note
-- strictement interne, jamais transmise à la cliente.
alter table commandes add column if not exists commentaire text;
alter table commandes add column if not exists commentaire_visible boolean not null default false;

-- 2. Longueur maximale, revérifiée par Postgres à chaque update (pas
-- seulement à la saisie) — même principe de défense en profondeur que le
-- plafond de la remise (supabase-commande-remise-migration.sql) : le
-- contrôle côté écran (compteur de caractères, voir Nouvelle commande)
-- n'est jamais la seule protection.
alter table commandes drop constraint if exists commandes_commentaire_longueur_check;
alter table commandes add constraint commandes_commentaire_longueur_check
  check (commentaire is null or char_length(commentaire) <= 300);

-- 3. Un commentaire ne peut être marqué visible sur la confirmation que
-- s'il existe réellement et n'est pas une chaîne vide/uniquement des
-- espaces — empêche qu'un commentaire effacé après coup reste
-- "visible" sans aucun texte à afficher (l'écran désactive déjà la case
-- tant que le champ est vide, cette contrainte protège le même invariant
-- au niveau base, y compris contre un appel direct à l'API REST).
alter table commandes drop constraint if exists commandes_commentaire_visible_check;
alter table commandes add constraint commandes_commentaire_visible_check
  check (not commentaire_visible or (commentaire is not null and char_length(trim(commentaire)) > 0));

comment on column commandes.commentaire is 'Note libre facultative sur la commande (300 caractères maximum) — toujours affichée en texte brut échappé, jamais interprétée comme du HTML.';
comment on column commandes.commentaire_visible is 'Si vrai, le commentaire est affiché sur la confirmation/l''aperçu avant impression/le PDF — jamais sur le bon de retour ni dans le message WhatsApp. Faux par défaut (note interne tant que non cochée).';

-- Aucun contrôle "boutique en ligne" à ajouter ici : toute commande
-- source = 'boutique_en_ligne' est déjà intégralement verrouillée en
-- écriture par trg_verrouiller_commande_boutique_en_ligne (supabase-
-- boutique-en-ligne-migration.sql), qui refuse déjà toute UPDATE
-- 'authenticated' sur une telle ligne, commentaire compris.

-- Aucune autre table ni fonction (Caisse, dîme, retours, CA) n'est
-- concernée : le commentaire est une note d'affichage pure, sans aucun
-- effet sur un calcul financier.
