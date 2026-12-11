-- ============================================================
-- CONFIRMATIONS PUBLIQUES — lien court pour le bouton « Envoyer sur
-- WhatsApp » de la confirmation de commande
-- À exécuter une fois dans l'éditeur SQL Supabase. Rejouable sans risque
-- (create table/policy if not exists, create or replace function).
--
-- Remplace la version précédente du bouton (téléchargement direct du PDF
-- puis jointure manuelle dans WhatsApp, aucun lien) : désormais, le PDF
-- est hébergé dans un bucket privé et partagé via une page publique
-- courte (doka.ci/c/<code>), avec une vraie carte d'aperçu WhatsApp
-- (Open Graph).
-- ============================================================

-- 1. Bucket Storage privé pour les PDF de confirmation.
--
-- Volontairement PAS public (contrairement à article-photos, voir
-- supabase-storage-setup.sql) : un PDF de confirmation peut contenir le
-- nom/téléphone/adresse du client (voir components/Receipt.js), jamais
-- destiné à être deviné/listé par n'importe qui. Chemin
-- "<business_id>/<commande_id>.pdf" (même convention que
-- "<business_id>/<uuid>.<ext>" pour article-photos) : déterministe par
-- commande, donc un nouvel envoi remplace simplement l'ancien PDF
-- (upsert, voir lib/confirmationsPubliques.js) plutôt que d'en
-- accumuler un par clic. commande_id (uuid aléatoire, jamais affiché nulle
-- part publiquement — seul commandes.numero, séquentiel, l'est) joue déjà
-- le rôle de "nom non devinable" pour le fichier lui-même ; le lien
-- réellement partagé au client est le code de confirmations_publiques
-- ci-dessous, pas ce chemin.
insert into storage.buckets (id, name, public)
values ('confirmations-pdf', 'confirmations-pdf', false)
on conflict (id) do nothing;

drop policy if exists "La boutique lit ses propres PDF de confirmation" on storage.objects;
create policy "La boutique lit ses propres PDF de confirmation"
  on storage.objects for select
  using (
    bucket_id = 'confirmations-pdf'
    and (storage.foldername(name))[1] in (
      select id::text from businesses where owner_id = auth.uid()
    )
  );

drop policy if exists "La boutique dépose ses propres PDF de confirmation" on storage.objects;
create policy "La boutique dépose ses propres PDF de confirmation"
  on storage.objects for insert
  with check (
    bucket_id = 'confirmations-pdf'
    and (storage.foldername(name))[1] in (
      select id::text from businesses where owner_id = auth.uid()
    )
  );

drop policy if exists "La boutique remplace ses propres PDF de confirmation" on storage.objects;
create policy "La boutique remplace ses propres PDF de confirmation"
  on storage.objects for update
  using (
    bucket_id = 'confirmations-pdf'
    and (storage.foldername(name))[1] in (
      select id::text from businesses where owner_id = auth.uid()
    )
  );

-- delete : utilisée seulement par le nettoyage planifié
-- (app/api/cron/nettoyer-confirmations/route.js), qui tourne avec la clé
-- service_role et n'a donc besoin d'aucune policy RLS pour fonctionner —
-- aucune policy delete n'est créée ici, un commerçant n'a normalement
-- jamais besoin de supprimer lui-même un PDF déjà déposé.

-- 2. Table des liens publics (le "code" dans doka.ci/c/<code>).
--
-- RLS activée SANS AUCUNE policy pour le rôle anon : un visiteur public
-- (page /c/[code]) ne peut donc jamais lire cette table directement, ce
-- qui empêche structurellement de la lister/parcourir. Le seul accès
-- public passe par lire_confirmation_publique() ci-dessous (security
-- definer, paramétrée par un code exact, jamais par une recherche/un
-- intervalle) — exactement ce que demande "sans jamais permettre de
-- lister ni de parcourir".
create table if not exists confirmations_publiques (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  commande_id uuid not null references commandes(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  pdf_path text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists idx_confirmations_publiques_commande on confirmations_publiques(commande_id);
create index if not exists idx_confirmations_publiques_expires on confirmations_publiques(expires_at);

alter table confirmations_publiques enable row level security;

-- La boutique authentifiée gère ses propres liens (réutilisation d'un
-- code non expiré pour la même commande, création sinon — voir
-- lib/confirmationsPubliques.js) : même idiome business_id in (select id
-- from businesses where owner_id = auth.uid()) que partout ailleurs dans
-- l'app (voir smartbiz-schema.sql, "Modèle répété pour chaque table liée
-- à business_id"). Aucune policy delete : la boutique n'a pas besoin de
-- supprimer elle-même un lien, le nettoyage planifié (service_role)
-- s'en charge à l'expiration.
drop policy if exists "La boutique lit ses propres liens de confirmation" on confirmations_publiques;
create policy "La boutique lit ses propres liens de confirmation"
  on confirmations_publiques for select
  using (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "La boutique crée ses propres liens de confirmation" on confirmations_publiques;
create policy "La boutique crée ses propres liens de confirmation"
  on confirmations_publiques for insert
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

-- 3. Lecture publique par code exact, uniquement — jamais par recherche.
--
-- security definer : contourne volontairement les policies ci-dessus
-- (aucune n'autorise anon) pour les rôles anon/authenticated, mais
-- seulement via ce chemin précis, jamais par un accès direct à la table.
-- Renvoie une ligne vide (pas d'erreur, pas de distinction) aussi bien
-- pour un code inconnu que pour un code expiré — jamais de signal qui
-- permettrait de distinguer les deux, voir app/c/[code]/page.js, qui
-- affiche le même message générique dans les deux cas.
create or replace function lire_confirmation_publique(p_code text)
returns table (
  numero text,
  livraison_type text,
  langue text,
  business_name text,
  business_logo_url text,
  pdf_path text
)
language sql
security definer
set search_path = public
stable
as $$
  select
    c.numero,
    c.livraison_type,
    coalesce(b.langue, 'fr'),
    coalesce(b.name, 'Doka'),
    coalesce(b.logo_url, (select logo_url from parametres_globaux limit 1)),
    cp.pdf_path
  from confirmations_publiques cp
  join commandes c on c.id = cp.commande_id
  join businesses b on b.id = cp.business_id
  where cp.code = p_code
    and cp.expires_at > now();
$$;

grant execute on function lire_confirmation_publique(text) to anon, authenticated;

-- 4. Nettoyage des liens/PDF de plus de 30 jours.
--
-- Pas de fonction dédiée ici : la route planifiée
-- app/api/cron/nettoyer-confirmations (clé service_role, qui contourne
-- déjà RLS) lit directement les lignes expirées de confirmations_publiques
-- pour connaître leurs pdf_path, les supprime du bucket Storage via l'API
-- Storage (seul moyen d'effacer réellement les octets, pas seulement la
-- ligne de métadonnées storage.objects — une suppression SQL directe de
-- cette dernière ne libérerait pas le fichier sous-jacent), puis supprime
-- ces lignes de la table. Voir vercel.json pour la planification
-- quotidienne.
