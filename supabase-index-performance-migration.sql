-- ============================================================
-- INDEX DE PERFORMANCE sur les colonnes filtrées/triées les plus
-- fréquentes (boutique, statut, date, client, article) — additive,
-- rejouable sans risque (create index if not exists). Ne change ni
-- calcul, ni donnée, ni résultat d'aucune requête : seulement leur
-- vitesse. À exécuter une fois dans l'éditeur SQL Supabase, de
-- préférence hors heure de forte affluence — `commandes` et
-- `commande_lignes` grandissent avec l'historique de la boutique et
-- n'avaient jusqu'ici AUCUN index au-delà de leur clé primaire : la
-- création peut prendre quelques secondes à quelques minutes selon le
-- volume déjà accumulé, avec un verrou bref en écriture sur la table
-- concernée (CREATE INDEX CONCURRENTLY évité ici par cohérence avec le
-- reste de ce dépôt, qui n'en utilise nulle part ailleurs).
-- ============================================================

-- commandes : la table la plus interrogée de toute l'app (Dashboard,
-- liste des commandes, détail client, rappel "Commandes à emballer",
-- Trésorerie...) — chaque requête filtre business_id, la plupart
-- ajoutent statut puis trient par created_at. Un seul index composite
-- sert les trois usages (préfixe gauche) : business_id seul, business_id
-- + statut, et business_id + statut + tri created_at.
create index if not exists commandes_business_statut_date_idx
  on commandes (business_id, statut, created_at desc);

-- Historique des commandes d'un client (fiche client) — jamais indexé
-- jusqu'ici, obligeant un parcours complet de la table pour retrouver les
-- commandes d'un seul client.
create index if not exists commandes_client_idx
  on commandes (client_id);

-- commande_lignes : une référence vers commandes (et vers articles) SANS
-- aucun index sur la colonne de clé étrangère elle-même — Postgres
-- n'indexe jamais automatiquement ce côté d'une contrainte "references".
-- Conséquence concrète : chaque commande affichée (détail, liste,
-- export), chaque reçu, chaque calcul de stock théorique/quantité en
-- attente par article (Nouvelle commande, Articles) déclenchait un
-- parcours complet de commande_lignes pour retrouver les lignes d'UNE
-- seule commande ou d'UN seul article.
create index if not exists commande_lignes_commande_idx
  on commande_lignes (commande_id);
create index if not exists commande_lignes_article_idx
  on commande_lignes (article_id);

-- articles : liste paginée/recherchée (filtre actif + catégorie), stock
-- théorique du Dashboard (business_id + actif) — jamais indexé au-delà de
-- la clé primaire.
create index if not exists articles_business_actif_idx
  on articles (business_id, actif);
create index if not exists articles_business_categorie_idx
  on articles (business_id, categorie_id);

-- clients : liste filtrée par actif (voir supabase-clients-actif-
-- migration.sql) — même constat, jamais indexé.
create index if not exists clients_business_actif_idx
  on clients (business_id, actif);

-- push_subscriptions : relue à chaque tâche planifiée (rappel
-- d'expiration, rapport hebdomadaire, Commandes à emballer) pour chaque
-- boutique concernée, filtrée uniquement par business_id.
create index if not exists push_subscriptions_business_idx
  on push_subscriptions (business_id);

-- ------------------------------------------------------------
-- Vérification après exécution : chacune des 8 lignes ci-dessous doit
-- apparaître (indexname), confirmant la création.
-- ------------------------------------------------------------
-- select tablename, indexname
-- from pg_indexes
-- where indexname in (
--   'commandes_business_statut_date_idx',
--   'commandes_client_idx',
--   'commande_lignes_commande_idx',
--   'commande_lignes_article_idx',
--   'articles_business_actif_idx',
--   'articles_business_categorie_idx',
--   'clients_business_actif_idx',
--   'push_subscriptions_business_idx'
-- )
-- order by tablename, indexname;
