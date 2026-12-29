# SmartBiz — app Next.js + Supabase

Mini ERP pour petits commerçants (formule autonome). Cette app remplace le
prototype `smartbiz.jsx` (données en mémoire) par une vraie application
Next.js connectée à Supabase, avec authentification, isolation des données
par boutique (Row Level Security) et abonnement payant.

La marque affichée aux utilisateurs est **Doka** (page de connexion,
sidebar, pied de page des reçus, PWA…) — seuls le nom du dépôt, le schéma
Supabase et les identifiants internes du code gardent le nom historique
« SmartBiz ».

## Stack

- Next.js 16 (App Router, JavaScript)
- `@supabase/supabase-js` (auth + base de données Postgres)
- `recharts` (graphiques du tableau de bord et de la trésorerie)
- `lucide-react` (icônes)
- `react-markdown` (rendu des pages légales — CGU, Confidentialité, Mentions légales)
- `xlsx` (SheetJS Community Edition — génération des exports .xlsx)

## Démarrage

```bash
npm install
cp .env.local.example .env.local   # puis renseigne tes identifiants Supabase
npm run dev
```

L'app tourne sur http://localhost:3000.

Avant de pouvoir uploader des photos d'articles, exécute une fois
`supabase-storage-setup.sql` dans l'éditeur SQL de ton projet Supabase (crée
le bucket `article-photos` et ses règles d'accès) — voir la section
« Photos d'articles » plus bas.

Exécute aussi une fois, dans l'ordre, `supabase-clients-actif-migration.sql`
(ajoute la colonne `clients.actif`, nécessaire à la désactivation de
clients — voir « Clients : suppression vs désactivation » plus bas),
`supabase-commandes-statut-migration.sql` puis
`supabase-commandes-livraison-migration.sql` (ajoutent et font évoluer
`commandes.statut` — voir « Commandes : cycle de vie » plus bas),
`supabase-businesses-devise-migration.sql` (ajoute la colonne
`businesses.devise` — voir « Devise » plus bas),
`supabase-businesses-langue-migration.sql` (ajoute la colonne
`businesses.langue` — voir « Langue » plus bas),
`supabase-articles-unite-migration.sql` (ajoute la colonne
`articles.unite` — voir « Unité de mesure » plus bas), et enfin
`supabase-businesses-admin-migration.sql` (ajoute `businesses.is_admin` et
`businesses.email`, la policy RLS et la fonction associées — voir « Espace
Administration » plus bas), et enfin
`supabase-paiements-manuels-migration.sql` (colonnes de justificatif sur
`paiements_abonnement`, RLS durcie, nouvelle table `parametres_globaux` —
voir « Paiement manuel vérifié » plus bas ; nécessite que la migration
précédente ait déjà été exécutée), et enfin
`supabase-parametres-globaux-logo-migration.sql` (colonnes de logo/icônes sur
`parametres_globaux`, policy de lecture rendue publique — voir « Logo
Doka (marque de la plateforme) » plus bas ; nécessite
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-businesses-owner-unique-migration.sql` (fusionne les doublons
`businesses` déjà existants puis ajoute une contrainte unique sur
`owner_id` — voir « Fonctionnement du compte / abonnement » plus bas), et
enfin `supabase-admin-scope-abonnement-migration.sql` (retire l'accès
direct de l'administratrice à la table `businesses` et le remplace par
trois fonctions limitées aux colonnes d'abonnement — voir « Espace
Administration » plus bas ; nécessite
`supabase-businesses-admin-migration.sql`), et enfin
`supabase-support-telephone-migration.sql` (colonne `support_telephone`
sur `parametres_globaux` — voir « Aide / Support » plus bas ; nécessite
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-revenus-admin-migration.sql` (colonne `valide_at` sur
`paiements_abonnement`, avec rétro-remplissage pour les paiements déjà
validés — voir « Revenus Doka » plus bas ; nécessite
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-mode-affichage-migration.sql` (colonne `mode_affichage` sur
`businesses`, `clair` par défaut — voir « Mode sombre » plus bas), et
enfin `supabase-telephone-text-migration.sql` (garantit explicitement que
`wave_telephone`/`support_telephone` sont bien de type `text` — voir
« Aide / Support » plus bas ; nécessite
`supabase-support-telephone-migration.sql`), et enfin
`supabase-notifications-migration.sql` (nouvelle table `notifications`,
RLS, déclencheur sur `paiements_abonnement` et fonction de génération des
rappels d'expiration — voir « Centre de notifications » plus bas ;
nécessite `supabase-businesses-admin-migration.sql` et
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-rapport-stock-horaire-migration.sql` (colonnes d'horaire sur
`businesses` et fonction de sélection des boutiques dues — voir « Rapport
de stock automatique » plus bas), et enfin
`supabase-rapport-stock-heure-fixe-migration.sql` (adapte cette fonction
au déclenchement quotidien à heure fixe du plan Vercel Hobby — voir
« Rapport de stock automatique » plus bas ; nécessite
`supabase-rapport-stock-horaire-migration.sql`), et enfin
`supabase-rapport-stock-retrait-heure-migration.sql` (retire la colonne
`rapport_stock_heure`, devenue inutile — voir « Rapport de stock
automatique » plus bas ; nécessite
`supabase-rapport-stock-heure-fixe-migration.sql`), et enfin
`supabase-notifications-formule-migration.sql` (mentionne la formule du
commerçant dans les notifications admin de justificatif et d'inscription
— voir « Centre de notifications » plus bas ; nécessite
`supabase-notifications-migration.sql`), et enfin
`supabase-generer-notifications-expiration-onconflict-fix-migration.sql`
(corrige une clause `ON CONFLICT` ne correspondant à aucune contrainte,
qui faisait échouer `generer_notifications_expiration()` à chaque appel —
voir « Centre de notifications » plus bas ; nécessite
`supabase-notifications-migration.sql`), et enfin
`supabase-rapport-stock-retrait-migration.sql` (retire la fonctionnalité
de rapport de stock automatique, jugée redondante — voir « Rapport de
stock automatique — retiré » plus bas ; nécessite
`supabase-rapport-stock-retrait-heure-migration.sql`), et enfin
`supabase-admin-reject-payment-migration.sql` (fait aussi repasser
`businesses.subscription_status` à un état bloqué quand l'administratrice
rejette un justificatif, plutôt que de ne toucher que
`paiements_abonnement.statut` — voir « Paiement manuel vérifié » plus bas ;
nécessite `supabase-admin-scope-abonnement-migration.sql` et
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-businesses-colonnes-restreintes-migration.sql` (retire à
`authenticated` le droit d'écrire n'importe quelle colonne de sa propre
ligne `businesses` — notamment `subscription_status` et `is_admin` — et
ajoute la fonction `verifier_expiration_abonnement` qui reprend la
bascule d'expiration jusque-là faite par un update direct du client ; voir
le point 9 de « Fonctionnement du compte / abonnement » plus bas ;
nécessite `supabase-businesses-admin-migration.sql` et
`supabase-admin-scope-abonnement-migration.sql`), et enfin
`supabase-admin-reject-payment-anticipe-migration.sql` (remplace
`admin_reject_payment` pour qu'un rejet ne coupe plus un accès déjà
valide — renouvellement anticipé rejeté avant l'échéance réelle en
cours — et notifie alors le commerçant via le centre de notifications ;
voir le point 10 de « Fonctionnement du compte / abonnement » plus bas ;
nécessite `supabase-admin-reject-payment-migration.sql`), et enfin
`supabase-notifications-renouvellement-anticipe-migration.sql` (ajoute
un déclencheur qui notifie de la même façon le commerçant à l'envoi d'un
renouvellement anticipé, pendant du côté « envoi » de ce même point 10 ;
nécessite `supabase-notifications-migration.sql` et
`supabase-admin-reject-payment-anticipe-migration.sql`), et enfin
`supabase-validation-paiement-installation-migration.sql` (remplace
`admin_mark_subscription_paid` : calcule désormais la nouvelle date
d'expiration côté serveur plutôt que de faire confiance à une valeur
transmise par le client, fait passer le justificatif associé à `reussi`
dans la même opération atomique, et ajoute le suivi des frais
d'installation de la formule Clé en main — voir « Espace Administration »
et « Paiement manuel vérifié » plus bas ; nécessite
`supabase-admin-scope-abonnement-migration.sql` et
`supabase-paiements-manuels-migration.sql`), et enfin
`supabase-alerte-paiement-serveur-migration.sql` puis
`supabase-alerte-paiement-formule-fix-migration.sql` — historique,
toujours nécessaires comme prérequis (activent `pg_net`, entre autres)
mais dont le comportement (appel e-mail via `pg_net`) a depuis été
entièrement remplacé par les deux migrations suivantes, l'e-mail
n'ayant jamais pu être fiabilisé — voir « Notifications push (Web
Push) » plus bas pour le remplacement. Et enfin
`supabase-push-notifications-migration.sql` (table `push_subscriptions`
+ RLS, et remplace à nouveau `notifier_admins_nouveau_justificatif` pour
appeler une notification push plutôt que l'e-mail Resend — supprime aussi
les secrets Vault de l'ancien mécanisme devenus inutiles ; nécessite
`supabase-notifications-formule-migration.sql`) et
`supabase-confirmation-paiement-migration.sql` (remplace
`admin_mark_subscription_paid` une troisième fois pour ajouter une
notification 🔔 au commerçant quand son paiement est validé ; nécessite
`supabase-validation-paiement-installation-migration.sql`), et enfin
`supabase-admin-liste-paiements-migration.sql` (ajoute `plan` au retour
de `admin_list_businesses`, pour afficher la formule dans la nouvelle
liste des paiements en attente et sur la page de détail — voir « Espace
Administration » plus bas ; et fait passer `business_id` dans le payload
push, pour que la notification emmène directement sur le paiement
concerné — voir « Notifications push (Web Push) » plus bas ; nécessite
`supabase-admin-scope-abonnement-migration.sql` et
`supabase-push-notifications-migration.sql`).

## Variables d'environnement

Voir `.env.local.example`. Ces deux clés viennent de **Project Settings →
API** dans Supabase. La clé publique (`sb_publishable_...` ou l'ancienne clé
`anon`) est faite pour être exposée côté client — la sécurité est assurée par
les règles RLS définies dans `smartbiz-schema.sql`, pas par le secret de la
clé.

`SUPABASE_SERVICE_ROLE_KEY` et `CRON_SECRET` sont requises pour le rappel
d'expiration planifié et pour les notifications push (voir « Centre de
notifications » et « Notifications push (Web Push) » plus bas) — sans
elles, le reste de l'application fonctionne normalement.
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `PUSH_ADMIN_SECRET`
sont requises pour les notifications push à l'administratrice (voir
« Notifications push (Web Push) » plus bas) — sans elles, l'envoi de
justificatif fonctionne quand même, seule cette notification est ignorée.

`.env.local` n'est jamais commité (voir `.gitignore`).

## Fonctionnement du compte / abonnement

1. Un commerçant crée un compte sur `/login` (onglet « Créer un compte »).
2. À la première connexion, une ligne est automatiquement créée dans
   `businesses` avec `owner_id = auth.uid()`, `subscription_status = 'essai'`
   et `subscription_expires_at` = date de création + 7 jours (colonne déjà
   présente dans `smartbiz-schema.sql`, jusque-là inutilisée — voir
   `lib/AuthProvider.js`, `ensureBusiness`). `owner_id` est **unique**
   (`supabase-businesses-owner-unique-migration.sql`) : un compte ne peut
   jamais avoir deux boutiques. `ensureBusiness` fait une lecture puis une
   création, ce qui reste théoriquement une course entre onglets/appels
   concurrents — c'est justement la contrainte unique qui tranche en base ;
   côté client, un conflit (code Postgres `23505`) fait simplement relire la
   ligne déjà créée par l'appel gagnant plutôt que d'échouer.
3. **Pendant l'essai**, l'accès à l'application est complet, comme avec un
   abonnement `actif`. La sidebar affiche un indicateur discret du nombre de
   jours restants (« Essai — X jours restants »).
4. **À l'expiration** de `subscription_expires_at`, le statut bascule
   automatiquement — l'application n'ayant pas de tâche planifiée côté
   serveur, cette bascule est vérifiée paresseusement à chaque connexion /
   chargement de la boutique (`verifierExpirationAbonnement` dans
   `lib/AuthProvider.js`) plutôt que par un cron. Deux cas selon le statut
   précédent, chacun avec son propre écran de blocage dédié
   (`app/(app)/layout.js`) — jamais le même texte entre les deux, voir
   plus bas :
   - un essai dépassé (jamais payé) passe à `en_attente_paiement` →
     `components/PremierPaiement.js` (message d'accueil « premier
     paiement ») ;
   - un abonnement `actif` dépassé (payé, puis expiré) passe à `expire`
     → `components/Reabonnement.js` (message de réabonnement).

   Dans les deux cas, l'accès à l'application (Tableau de bord, Commandes,
   Articles, Clients, Catalogue, Paramètres) est bloqué. Un compte
   `suspendu` (pas forcément lié à un problème de paiement) affiche un
   troisième écran sans flux de paiement, `components/CompteSuspendu.js`.
5. Le passage à `actif` (fin d'essai payée ou renouvellement classique) se
   fait via le circuit de paiement manuel vérifié décrit ci-dessous
   (« Marquer comme payé » dans l'espace Administration, une fois le
   justificatif contrôlé) ; le webhook CinetPay (voir
   `smartbiz-backend-roadmap.md`) l'automatisera plus tard — indépendamment
   du statut précédent.
6. **Exception admin** : un compte `is_admin = true` garde un accès complet
   quel que soit son `subscription_status`/`subscription_expires_at` — le
   blocage automatique à l'expiration ne concerne que les comptes
   commerçants classiques. Cette exception est appliquée à deux endroits :
   `verifierExpirationAbonnement` (`lib/AuthProvider.js`) ne bascule jamais
   le statut d'un compte admin, et la condition de blocage dans
   `app/(app)/layout.js` ignore le statut si `business.is_admin` — donc
   aussi bien à la connexion qu'à toute revérification pendant la
   navigation (le `business` du contexte `AuthProvider` est partagé par
   toute l'app).
7. **Revérification en cours de session** (`app/(app)/layout.js`) : au-delà
   du calcul d'expiration paresseux du point 4 (qui ne se déclenche qu'à la
   connexion/au chargement initial de la boutique), un `useEffect` déclenché
   à chaque changement de route (`usePathname`) rappelle `refreshBusiness()`
   — sauf au tout premier rendu, déjà couvert par le chargement initial de
   `AuthProvider`. Sans ça, un compte encore `actif`/`essai` dont le
   justificatif de renouvellement anticipé vient d'être rejeté par
   l'administratrice (voir « Espace Administration » plus bas) gardait un
   accès complet jusqu'à une déconnexion/reconnexion manuelle : l'état
   `business` de `AuthProvider`, chargé une seule fois, ne reflétait jamais
   le changement fait côté base par une autre session. Avec ce correctif, le
   blocage prend effet dès la prochaine navigation du commerçant — pas
   besoin de se déconnecter. Une déconnexion forcée côté serveur au moment
   même du rejet (plutôt que d'attendre cette prochaine navigation) a été
   envisagée puis écartée : elle demanderait une route API dédiée avec
   `SUPABASE_SERVICE_ROLE_KEY` et, la révocation d'un jeton Supabase déjà
   émis n'étant pas instantanée, ne garantirait de toute façon pas un
   blocage plus immédiat que cette revérification par navigation.
8. **Deuxième ligne de défense, indépendante de `subscription_status`**
   (`lib/AuthProvider.js`, state `paiementInfo` — `{ statut: null |
   'en_attente' | 'echoue', bloquant: boolean }`, calculé par
   `dernierPaiementBlocage()` dans `lib/paiements.js`) : le point 6
   (`admin_reject_payment`) met déjà `subscription_status` à jour au
   moment du rejet, mais un commerçant a pu malgré tout garder l'accès
   pendant qu'un justificatif était encore en attente ou avait été rejeté
   — le cas typique est un renouvellement anticipé pendant que le compte
   est encore `actif`/`essai` (carte « Abonnement » de Paramètres, ou
   « Changer ma formule ») : le nouveau justificatif ne touche jamais
   `subscription_status` tant qu'il n'est pas validé par
   l'administratrice, donc rien ne bloquait l'accès dans ce cas précis.
   L'accès dépend donc aussi, indépendamment de `subscription_status`, du
   dernier `paiements_abonnement` de la boutique — **mais uniquement
   quand le compte n'a pas déjà un accès valide en cours** (voir point 10
   ci-dessous pour la nuance du renouvellement anticipé, qui ne doit
   jamais être bloquant). `paiementInfo.bloquant` distingue les deux :
   vrai seulement si le dernier paiement est `en_attente`/`echoue` **et**
   que le compte n'a pas déjà un accès valide (premier paiement jamais
   validé, ou abonnement réellement expiré) ; dans ce cas l'accès est
   bloqué **quelle que soit la valeur de `subscription_status`** — y
   compris `actif` ou `essai` par erreur/chemin non prévu. Recalculé dans
   `ensureBusiness` (donc à chaque connexion, chaque `getSession()` au
   chargement de l'app, et chaque `refreshBusiness()` — voir point 7 pour
   la revérification par navigation), jamais uniquement de façon
   différée — `business` et `paiementInfo` sont mis à jour par deux
   `setState` volontairement appelés l'un juste après l'autre, sans
   `await` entre eux (React les regroupe alors en un seul rendu), pour
   éviter un rendu intermédiaire où `business` refléterait déjà un compte
   débloqué avant que `paiementInfo` n'ait rattrapé le retard d'un
   aller-retour réseau. Sans écran de blocage dédié pour ce cas précis
   (`expire`/`suspendu` restent décidés par `subscription_status` seul
   quand ils s'appliquent), l'accès retombe sur `PremierPaiement.js`, qui
   affiche l'un des trois messages (`premierPaiement`, `paiementEnAttente`
   ou `paiementRejete`, selon `paiementInfo.statut`) — même logique dans
   `Reabonnement.js` avec son propre message par défaut. Un nouvel envoi
   de justificatif (`PaiementAbonnement.js`) devient aussitôt le paiement
   le plus récent (`statut = 'en_attente'`) et déclenche lui-même un
   `refreshBusiness()` sans attendre la prochaine navigation ; la
   validation par l'administratrice réactive ensuite le compte normalement.
9. **Colonnes de `businesses` restreintes en écriture**
   (`supabase-businesses-colonnes-restreintes-migration.sql`) — la vraie
   cause probable d'un cas où un commerçant a retrouvé l'accès à son
   compte après un simple envoi de justificatif, sans aucune validation
   admin, alors qu'aucun code applicatif (client ou fonction SQL) ne fait
   passer `subscription_status` à `'actif'` en dehors de
   `admin_mark_subscription_paid` (voir point 5). La policy RLS de
   `businesses` (`for all using (owner_id = auth.uid())`) n'a jamais
   restreint les *colonnes* qu'un commerçant peut écrire sur sa propre
   ligne — seulement les lignes visibles — et Supabase accorde par défaut
   les droits `INSERT`/`UPDATE`/`DELETE` complets à `authenticated` sur
   les tables du schéma public. Un commerçant authentifié pouvait donc,
   via un appel direct à l'API REST Supabase (n'importe quel outil HTTP
   avec son propre jeton — pas besoin de passer par l'app ni par un bug
   de son code), modifier `subscription_status` (se remettre `'actif'`
   lui-même) ou même `is_admin` sur sa propre ligne, y compris dès
   l'inscription. `INSERT`/`UPDATE`/`DELETE` sont maintenant révoqués pour
   `authenticated` puis regrantés colonne par colonne : `INSERT` ne couvre
   que ce qu'`ensureBusiness` pose à l'inscription (`owner_id`, `email`,
   `name`, `plan`, `subscription_status`, `subscription_expires_at` — mais
   jamais `is_admin`, qui garde sa valeur par défaut `false` quoi que le
   client envoie) ; `UPDATE` ne couvre que les colonnes que l'app modifie
   légitimement depuis le client (`name`, `logo_url`, `theme_key`,
   `mode_affichage`, `devise`, `langue`, `notif_email`,
   `confirmation_email`, `plan`, `next_numero`) — jamais
   `subscription_status`, `subscription_expires_at`, `is_admin`,
   `owner_id` ni `email`. `DELETE` est retiré aussi : supprimer sa propre
   ligne aurait permis de relancer un essai gratuit de 7 jours à la
   prochaine connexion (`ensureBusiness` recrée la ligne faute d'en
   trouver une). La bascule paresseuse d'expiration
   (`verifierExpirationAbonnement`, point 4) était le seul autre endroit
   du code à écrire `subscription_status` par un update direct du client
   — remplacée par la fonction `verifier_expiration_abonnement`
   (`SECURITY DEFINER`, vérifie `owner_id = auth.uid()`, recalcule tout
   côté serveur à partir de la ligne réelle en base). Les fonctions
   `admin_*` continuent de fonctionner normalement : `SECURITY DEFINER`
   les rend indépendantes de ces `GRANT`.
10. **Renouvellement anticipé : le blocage du point 8 ne s'applique
    jamais à un accès déjà valide** (`accesDejaValide()` dans
    `lib/paiements.js`) — un commerçant peut envoyer un nouveau
    justificatif (carte « Abonnement » de Paramètres, ou « Changer ma
    formule ») avant l'expiration de sa période en cours, pendant que le
    compte est encore `actif` **ou** `essai` avec `subscription_expires_at`
    dans le futur (généralisation volontaire de `actif` à `essai` aussi,
    par cohérence : les deux formulaires de renouvellement anticipé sont
    accessibles depuis les deux statuts). Dans ce cas précis,
    `dernierPaiementBlocage()` renvoie toujours `statut` (`'en_attente'`
    ou `'echoue'`) mais force `bloquant` à `false` — le commerçant garde un
    accès normal jusqu'à sa vraie date d'expiration, sans aucun écran de
    blocage. L'information reste néanmoins visible, mais via le centre de
    notifications existant (`NotificationBell.js`, voir « Centre de
    notifications » plus bas) plutôt qu'un bandeau dédié dans
    `app/(app)/layout.js` : deux nouveaux déclencheurs `SECURITY DEFINER`
    insèrent chacun une notification pour le commerçant lui-même (jamais
    pour l'administratrice, à la différence du trigger déjà existant sur
    tout nouveau justificatif) —
    `notifier_commercant_renouvellement_anticipe()`
    (`supabase-notifications-renouvellement-anticipe-migration.sql`,
    déclenché à l'insertion d'un paiement `en_attente`, condition identique
    à `accesDejaValide()`) au moment de l'envoi, et une insertion
    équivalente ajoutée dans `admin_reject_payment`
    (`supabase-admin-reject-payment-anticipe-migration.sql`) au moment du
    rejet, dans les deux cas seulement si l'accès reste valide — sinon rien
    de plus que le trigger existant (accès bloqué, écran dédié avec le
    message adapté, voir point 8). S'il est ensuite validé par
    l'administratrice (point 5, `admin_mark_subscription_paid`), la
    prolongation part déjà de la date d'expiration existante plutôt que de
    la date du jour (voir « Paiement manuel vérifié » plus bas) — un
    renouvellement anticipé ne fait donc jamais perdre de jours payés.
    S'il est rejeté, `admin_reject_payment` applique la même nuance côté
    statut que côté notification : il ne fait plus basculer
    `subscription_status` vers `'expire'`/`'en_attente_paiement'` quand
    l'échéance en cours n'est pas encore passée — sans ce correctif, le
    rejet aurait lui-même déclenché le blocage du point 7
    (`statutBloquant`, basé sur `subscription_status`) chez un commerçant
    dont l'accès payé restait pourtant valide ; seul le justificatif
    (`paiements_abonnement.statut = 'echoue'`) reflète alors le rejet,
    signalé par la notification ci-dessus, jusqu'à un nouvel envoi ou
    l'échéance réelle.

## Mot de passe oublié / changement de mot de passe

Deux parcours distincts, tous deux basés sur l'API Auth de Supabase — ce
dépôt ne stocke ni ne vérifie lui-même aucun mot de passe.

**Mot de passe oublié** (`app/login/page.js`) : un lien « Mot de passe
oublié ? » sous le champ mot de passe (visible seulement en mode
Connexion, jamais en Inscription) ouvre un écran dédié — même principe
que l'écran « Confirmez votre adresse » après inscription (remplace
entièrement tabs/formulaire tant qu'actif, jamais mélangé). Un e-mail
suffit, envoyé via `supabase.auth.resetPasswordForEmail(email, {
redirectTo: "<origine>/reinitialiser-mot-de-passe" })`. Le message de
confirmation est **volontairement identique que l'adresse corresponde ou
non à un compte existant** (« Si un compte existe avec cette adresse... »)
— Supabase ne renvoie de toute façon jamais d'erreur dans ce cas précis,
justement pour ne pas révéler si une adresse est inscrite (protection
contre l'énumération de comptes).

**Nouveau mot de passe** (`app/reinitialiser-mot-de-passe/page.js`,
nouvelle page autonome, hors du groupe `(app)` — même position
architecturale que `app/login/page.js` : toujours en français, jamais
wrappée par le paywall de `app/(app)/layout.js`, qui n'aurait aucun sens
tant qu'aucun nouveau mot de passe n'a encore été choisi). Le clic sur le
lien reçu par e-mail place un jeton de récupération dans l'URL, que
supabase-js échange automatiquement contre une session dès le chargement
de la page (`detectSessionInUrl`, activé par défaut) — cette page se
contente de vérifier via `getSession()`/`onAuthStateChange()` qu'une
session existe avant d'autoriser le formulaire (`pretAChanger`), puis
appelle `supabase.auth.updateUser({ password })`. Sans session détectée
(lien déjà utilisé, expiré, ou page ouverte directement sans passer par
l'e-mail), affiche « Lien invalide ou expiré » avec un retour vers
`/login` plutôt qu'un formulaire qui échouerait silencieusement.

**Changer son mot de passe depuis le compte** (`app/(app)/parametres/page.js`,
nouvelle section « Sécurité », visible pour tous les comptes y compris
admin) : ancien mot de passe + nouveau + confirmation. Supabase Auth n'a
pas d'endpoint dédié pour vérifier un mot de passe sans changer de
session, donc la confirmation réutilise `supabase.auth.signInWithPassword()`
avec l'e-mail déjà connu (`business.email`) — un échec signifie « mot de
passe actuel incorrect », un succès revalide au passage la session avant
l'`updateUser()`, sans effet de bord puisque c'est déjà le compte
connecté. Volontairement plus strict que le parcours « mot de passe
oublié » ci-dessus (qui n'exige rien de l'ancien mot de passe) : un
commerçant déjà connecté peut avoir laissé son appareil sans
surveillance, l'ancien mot de passe reste donc la seule confirmation
possible qu'il s'agit bien du titulaire du compte.

**`lib/authErrors.js`** : la correspondance erreur Supabase → message
clair en français (`getAuthErrorMessage`), jusqu'ici dupliquée nulle part
ailleurs (une seule fonction locale à `app/login/page.js`), extraite ici
et réutilisée par les trois écrans ci-dessus plus la connexion/inscription
d'origine — un seul endroit à mettre à jour si Supabase change un message
d'erreur ou si un nouveau cas apparaît (ex. « New password should be
different », « Auth session missing »).

**Configuration Supabase requise, hors de ce dépôt (aucun code ne peut la
remplacer)** :

- **Authentication → URL Configuration → Redirect URLs** : ajouter
  `<origine du site>/reinitialiser-mot-de-passe` (ou un motif générique
  couvrant déjà cette route) à la liste des URLs autorisées — sans ça,
  Supabase ignore silencieusement `redirectTo` et renvoie vers la Site
  URL par défaut du projet, page qui n'existe pas forcément.
- **Expéditeur des e-mails (Resend, `contact@doka.ci`)** : comme pour
  l'e-mail de confirmation d'inscription (voir plus haut, « aucun e-mail
  n'est envoyé par le code de ce dépôt, entièrement géré par Supabase
  Auth »), l'e-mail de réinitialisation est envoyé par Supabase Auth
  lui-même, pas par une route de ce dépôt (contrairement à l'e-mail Resend
  de rappel d'expiration, `app/api/cron/expiration-reminders`, qui lui
  est bien envoyé depuis le code). Pour qu'il parte réellement via Resend
  avec `contact@doka.ci` comme expéditeur, il faut configurer un
  fournisseur SMTP personnalisé dans **Authentication → Emails → SMTP
  Settings** du projet Supabase (host/port/identifiants SMTP de Resend,
  domaine `doka.ci` vérifié côté Resend, adresse d'expédition
  `contact@doka.ci`) — cette configuration ne se fait que dans le
  dashboard Supabase, jamais dans ce code, et n'a pas pu être vérifiée
  depuis cet environnement (aucun accès réseau sortant vers Supabase).
  Sans SMTP personnalisé configuré, Supabase envoie quand même l'e-mail
  via son propre service par défaut (volumes très limités, adresse
  d'expédition générique Supabase) — fonctionnel pour tester le parcours,
  mais pas la présentation finale attendue.

## Formule (plan)

Indépendante du statut d'abonnement ci-dessus (essai/actif/expiré...), la
formule (`businesses.plan` : `'autonome' | 'cle_en_main' | 'premium'`,
colonne déjà présente dans `smartbiz-schema.sql`, `'autonome'` par défaut)
détermine le niveau d'accompagnement dont bénéficie le commerçant — elle
n'a aucun effet automatique sur la facturation ou l'accès : la différence
de prix/paiement entre formules reste gérée manuellement, côté
Administration, par l'équipe Doka.

**À l'inscription** (`app/login/page.js`) : l'onglet « Créer un compte »
s'ouvre désormais sur une étape de choix de formule (les trois cartes,
avec prix affiché à côté du nom — même donnée `PLAN_PRICES`/`fmt` que
`PlanGrid`, en FCFA par défaut puisqu'aucune boutique/devise n'existe
encore à ce stade — puis accroche/description/avantages) avant le
formulaire habituel (nom de boutique/e-mail/mot de passe/CGU) — un lien
« Changer » permet d'y revenir. Le choix voyage dans les métadonnées
utilisateur Supabase
(`options.data.plan` de `supabase.auth.signUp`, même mécanisme que
`business_name`) et est repris par `ensureBusiness`
(`lib/AuthProvider.js`) à la création de la ligne `businesses`, avec
repli sur `'autonome'` si absent/invalide.

**Après l'inscription**, si `supabase.auth.signUp()` ne renvoie pas de
session immédiate (confirmation e-mail requise côté Supabase — voir
« Notifications push (Web Push) » plus bas pour un rappel : ce dépôt
n'envoie jamais lui-même cet e-mail), un état dédié (`awaitingConfirmation`)
remplace entièrement les onglets/formulaire par un simple écran « Confirmez
votre adresse » (icône enveloppe + message unique), plutôt que de rediriger
vers l'écran de connexion habituel avec un message temporaire — jamais
mélangé aux deux autres états (connexion / choix de formule + formulaire)
pour qu'il n'y ait aucune ambiguïté sur l'étape en cours. Une fois le lien
reçu par e-mail cliqué, le comportement habituel reprend (session établie
→ `onAuthStateChange` → `ensureBusiness` → redirection vers le compte),
sans lien avec cet état local de la page `/login`.

**`components/PlanGrid.js`** : grille des 3 formules côte à côte façon
page tarifaire (`.sb-plan-grid`, `repeat(3, 1fr)` — une seule colonne sous
860px), réutilisée partout où un commerçant choisit une formule. Chaque
colonne montre le nom, le prix mensuel (`lib/constants.js`, `PLAN_PRICES`,
formaté via `fmt`/`business.devise` — Clé en main garde le même abonnement
mensuel qu'Autonome, avec un frais d'installation ponctuel affiché en
plus, ex. « + 15 000 FCFA à l'installation »), l'accroche et la liste
d'avantages avec icône de coche (`lucide-react`, `Check`). La formule
active se distingue par une bordure `--accent`, un fond légèrement
différent et un badge ; `disableActive` contrôle si son bouton est
désactivé (rien à faire — cas « changer de formule » ci-dessous) ou reste
cliquable (premier paiement/réabonnement, qui doivent aboutir à un
paiement même si c'est la même formule qu'avant).

**Formule temporairement indisponible** (`lib/constants.js`,
`PLANS_INDISPONIBLES` — actuellement `["premium"]`) : la formule reste
visible partout (site vitrine, inscription, réabonnement, changement de
formule) mais grisée (`opacity: 0.6`), non cliquable, avec un badge
`sb-badge-amber` « Bientôt disponible »
(`parametres.formuleIndisponible`) à la place du bouton habituel.
Exception volontaire : une boutique dont c'est déjà la formule active
(`planActuel`) la voit normalement sélectionnable, pour ne jamais bloquer
le paiement/renouvellement d'un client déjà en Premium géré — seule une
**nouvelle** sélection est bloquée. `components/PlanGrid.js` gère ce cas
automatiquement (donc aussi le site vitrine, réabonnement, premier
paiement et changement de formule, tous basés dessus) ;
`app/login/page.js` (inscription, rendu de carte spécifique, pas
`PlanGrid`) applique la même logique séparément, sans l'exception
« formule déjà active » puisqu'une inscription n'a jamais de formule
existante.

**Dans Paramètres** : plus de grille complète affichée directement — une
carte « Formule » résume juste la formule actuelle (nom) et propose un
bouton « Changer ma formule » vers une page dédiée
(`app/(app)/parametres/formule/page.js`), en trois étapes avec bouton
retour à chaque étape : liste des formules (`PlanGrid`, formule active
désactivée) → détail de la formule choisie (nom, prix, description,
avantages) → paiement (`components/PaiementAbonnement.js`, avec le
montant de cette formule précise). Choisir une formule différente met à
jour `businesses.plan` immédiatement (`updateBusiness({ plan })`), avant
même la vérification du paiement — même logique que le reste de
l'application, la différence de prix/paiement réelle restant gérée
manuellement par l'équipe Doka. **Masqué entièrement pour un compte
administrateur** (carte « Abonnement » et bouton « Changer ma formule »),
avec redirection si l'URL est atteinte directement — l'abonnement ne
concerne jamais ce type de compte (accès permanent, voir plus haut).

**Premier paiement et réabonnement** (`components/PremierPaiement.js`,
`components/Reabonnement.js`) partagent le même bloc choix de formule +
paiement, `components/FormuleEtPaiement.js` : les trois formules y sont
toutes cliquables (y compris celle déjà en place), pour toujours aboutir
à un paiement quelle qu'elle soit.

**`components/PaiementAbonnement.js`** accepte un prop `plan` optionnel :
quand il est fourni (formule en cours de choix), le montant
affiché/enregistré vient de `PLAN_PRICES` pour cette formule précise ;
sans ce prop (renouvellement générique, hors changement de formule), il
reste basé sur `parametres_globaux.abonnement_prix` comme avant.

Les libellés/descriptions des trois formules sont centralisés dans
`lib/i18n` (`common.plans.<clé>.{nom,accroche,description,avantages}`,
fr/en) et réutilisés à l'identique par `app/login/page.js` (toujours en
français, comme le reste de cette page — sans les prix, propres aux
écrans authentifiés), `app/(app)/parametres/page.js`/`formule/page.js` et
les écrans de blocage (langue du compte). La liste des clés de formule
vit dans `lib/constants.js` (`PLANS`), pour rester alignée avec la
contrainte SQL ; les prix affichés (`PLAN_PRICES`) sont purement
indicatifs, la facturation réelle restant gérée manuellement.

## Photos d'articles (et logo de la boutique)

Les photos (formulaires « Nouvel article » et « Modifier l'article ») sont
envoyées vers **Supabase Storage**, bucket `article-photos` :

1. Choix de fichier classique (sélecteur natif du navigateur — sur mobile,
   ça propose automatiquement appareil photo ou galerie) ou copier-coller
   d'image (Ctrl+V, une fois la zone cliquée).
2. Aperçu immédiat pendant l'envoi (`components/ImageUploadField.js`).
3. Le fichier est stocké sous `<business_id>/<uuid>.<extension>` et l'URL
   publique renvoyée par Supabase est enregistrée dans `articles.image_url`.

Le **logo de la boutique** (page Paramètres, `businesses.logo_url`) réutilise
exactement le même composant `ImageUploadField`, avec un préfixe de dossier
dédié (`folder="logo"` → `<business_id>/logo/<uuid>.<extension>`) — même
bucket, pas de migration Storage supplémentaire.

**Configuration requise (une seule fois par projet Supabase)** : exécute
`supabase-storage-setup.sql` dans l'éditeur SQL — il crée le bucket
`article-photos` (lecture publique, écriture/suppression réservées au
propriétaire de la boutique via une policy sur `storage.objects`, sur le
même modèle que les policies RLS de `smartbiz-schema.sql`). Sans cette
étape, l'upload échoue avec un message explicite invitant à exécuter ce
script.

## Clients : suppression vs désactivation

- Un client **sans commande enregistrée** peut être supprimé définitivement
  (bouton « Supprimer », confirmation demandée).
- Un client **avec au moins une commande** ne peut pas être supprimé — la
  contrainte de clé étrangère `commandes.client_id` l'en empêcherait de
  toute façon (`ON DELETE` par défaut = `RESTRICT`). Le bouton proposé est
  alors « Désactiver » (`clients.actif = false`) : le client disparaît de la
  liste par défaut et du sélecteur de « Nouvelle commande », mais reste
  intact pour l'historique de ses commandes passées.
- La case « Afficher aussi les clients désactivés » réaffiche ces clients
  dans le tableau, avec un bouton « Réactiver ».
- Nécessite la migration `supabase-clients-actif-migration.sql` (voir
  Démarrage).

## Commandes : cycle de vie (en attente / livrée / annulée)

`commandes.statut` a trois valeurs possibles : `en_attente` (défaut à la
création) → `livree` ou `annulee`.

- **À la création**, quel que soit le mode boutique/livraison choisi, la
  commande démarre `en_attente` et **le stock n'est pas encore déduit**. Le
  volet « Livraison » du formulaire (boutique/livraison, zone, frais) reste
  purement indicatif du mode choisi par le client — indépendant de ce
  statut de suivi.
- **« Livré »** (uniquement sur une commande en attente) déclenche le
  déstockage définitif — un article insuffisant en stock réel bloque
  l'action avec un message clair — et passe le statut à `livree`. Le CA et
  la marge de la commande (déjà calculés à la création à partir des prix du
  moment) n'apparaissent dans les totaux et le graphique du Dashboard qu'à
  partir de ce moment (filtre `statut = 'livree'`).
- **« Modifier »** (client, articles/quantités, livraison, paiement) n'est
  possible que sur une commande en attente ; comme le stock n'a pas encore
  bougé, l'édition ne touche à aucun stock — seules les quantités saisies
  sont plafonnées par le stock réel disponible. Le CA/la marge sont
  recalculés à l'enregistrement à partir des prix actuels des articles.
- **« Annuler »** (au lieu d'une suppression définitive) n'est possible que
  sur une commande en attente — aucune restitution de stock n'est
  nécessaire puisqu'il n'a jamais été déduit — et demande confirmation
  (« Êtes-vous sûr de vouloir annuler cette commande ? »). Une commande
  livrée ou déjà annulée ne peut plus être ni modifiée ni annulée.
- La page Commandes affiche un indicateur du nombre de commandes en attente
  de livraison et un filtre Toutes / En attente de livraison / Livrées.
- Nécessite les migrations `supabase-commandes-statut-migration.sql` puis
  `supabase-commandes-livraison-migration.sql` (voir Démarrage) — la
  seconde bascule aussi les commandes déjà existantes vers `livree`
  (leur stock avait déjà été déduit sous l'ancien modèle).

## Acomptes sur commande, avec réservation du stock théorique

Un client peut verser un acompte sur une commande encore en attente de
livraison — enregistré dès maintenant (`commande_acomptes`,
`supabase-commande-acomptes-migration.sql` : `commande_id`, `business_id`,
`montant`, `mode_paiement`, `date_versement`, `statut` `'verse'` ou
`'rembourse'`, RLS identique aux autres tables rattachées directement à
`business_id`). **Reste à payer = total des ARTICLES uniquement
(`commandes.ca`, jamais `ca + livraison_frais`) − somme des acomptes au
statut `'verse'`** (`totalAcompteVerse()`/`resteAPayerArticles()`,
`app/(app)/commandes/[id]/page.js`) — jamais une colonne stockée, toujours
recalculé à partir des lignes réellement présentes. Les frais de
livraison restent toujours dus à la livraison, jamais avançables par un
acompte — voir « Correctif : frais de livraison jamais mêlés à un
acompte » plus bas pour le détail de cette règle et du bug qu'elle
corrige.

### Refonte : acompte et paiement complet mutuellement exclusifs

Revu en profondeur après la première version (toujours facultative et
indépendante du mode de paiement) : la saisie d'une commande distingue
désormais clairement deux chemins qui ne se recouvrent jamais.

**`app/(app)/nouvelle/page.js`, juste en dessous de la section Livraison**
(inchangée) : une case **« Acompte »**, décochée par défaut.

- **Cochée** : affiche « Montant de l'acompte » (validé : supérieur à 0
  et au plus égal au total des **articles** — jamais articles + livraison,
  voir le correctif plus bas —, sinon `nouvelle.acompteMontantInvalide`
  bloque l'enregistrement ; un montant égal au total des articles les
  solde dès la création, ce n'est pas une erreur) et « Mode de paiement »
  de l'acompte (Mobile
  Money ou Espèces) — **et masque entièrement** la section Paiement du bas
  : une commande avec acompte n'a pas de mode de paiement propre
  (`paiement_mode` retombe sur sa valeur par défaut, affichée « Espèces »,
  sans signification particulière) ni de `paye_totalite`, qui ne peut
  jamais être vrai en même temps qu'un acompte.
- **Décochée** : affiche la section Paiement (Espèces ou Mobile Money,
  avec son opérateur si Mobile Money — inchangé) et, en dessous, une
  nouvelle case **« Payé en totalité »**.

**Correctif central : choisir Mobile Money ne marque plus automatiquement
la commande comme payée.** Avant cette refonte, `paiement_mode ===
'mobile_money'` suffisait à afficher « Déjà payé » et à limiter le total
dû aux frais de livraison — mélangeant deux informations différentes (le
moyen de paiement utilisé, et si la commande est réglée). `paiement_mode`
(`'livraison' | 'mobile_money'`, label « Espèces » pour `'livraison'`
depuis cette refonte — voir plus bas) ne décrit désormais plus que le
moyen de paiement ; une nouvelle colonne booléenne **`commandes.paye_totalite`**
(ajoutée par `supabase-acomptes-paye-totalite-migration.sql`), cochée
volontairement via cette seule case, porte seule l'information « articles
déjà réglés, seuls les frais de livraison restent dus » — reprise par
`components/ResumeCommandeTotaux.js` (prop `dejaPaye`, plus directement
dérivée de `paiementMode`) et `components/Receipt.js` (`commande.paye_totalite`,
plus `paiement_mode === "mobile_money"`). Un client qui paie par Mobile
Money sans que la boutique coche « Payé en totalité » voit donc
maintenant, à raison, le total complet encore dû — exactement le
comportement attendu quand le paiement effectif n'a en réalité pas encore
eu lieu.

**Commande payée en totalité : aucun acompte possible**, ni à la création
(la case Acompte et « Payé en totalité » sont mutuellement exclusives
dans le formulaire) ni à la modification (voir plus bas) — et la règle est
reprise côté base : `verifier_stock_theorique_acompte()` (le même trigger
`before insert` sur `commande_acomptes` qui vérifie déjà le stock
théorique, étendu par cette seconde migration) refuse toute insertion si
`commandes.paye_totalite` est vrai, avec un message explicite, avant même
de regarder le stock.

**`commande_acomptes.mode_paiement` passe d'une liste de libellés**
(Espèces + les 4 opérateurs Mobile Money) **à deux valeurs codées**
(`'especes'` | `'mobile_money'`, `MODES_PAIEMENT_ACOMPTE` dans
`lib/constants.js`, labellisées à l'affichage via `lib/i18n`) — un
acompte n'a pas besoin de savoir quel opérateur a été utilisé,
contrairement à `commandes.paiement_mode` qui garde le sien
(`paiement_operateur`). Contrainte `check (mode_paiement in ('mobile_money',
'especes')) not valid` posée après normalisation des lignes déjà
enregistrées avec un ancien libellé — n'exige pas la revalidation
immédiate des lignes existantes, strict pour toute nouvelle insertion.

**« Solder la commande »** (`app/(app)/commandes/[id]/page.js`,
`solderCommande()`) : un seul bouton, à côté du reste à payer dans le
détail d'une commande avec acompte — jamais de bouton « Encaisser le
solde » séparé. Enregistre le reste à payer **des articles uniquement**
comme un dernier acompte (daté d'aujourd'hui, mode de paiement repris du
dernier acompte déjà versé — aucune saisie ; jamais les frais de
livraison, qui restent dus à la livraison), sauf s'il est déjà à 0
(plusieurs acomptes peuvent avoir déjà couvert tous les articles sans
jamais avoir été explicitement soldés), puis passe `commandes.solde` à
`true`. **Le bouton « Livré » ne
se débloque que via ce `solde` persisté**, jamais en recalculant le reste
à payer en direct (`marquerLivree()` vérifie `totalAcompteVerse(commande)
> 0 && !commande.solde`) — une commande reste bloquée tant que la
commerçante n'a pas explicitement confirmé le solde, même si la somme des
acomptes couvre déjà tout le total. « Ajouter un acompte » (un acompte
supplémentaire, tant que la commande n'est pas soldée) reste disponible
par ailleurs, masqué dès que `paye_totalite` ou `solde`.

**Modification d'une commande avec acompte** : la section Paiement/Payé
en totalité disparaît entièrement de la modale de modification dès que la
commande a déjà un acompte versé (seuls Ajouter un acompte/Solder la
commande, hors de cette modale, font encore évoluer ce qui est dû) ; et
le total **des articles** ne peut pas devenir inférieur aux acomptes déjà
versés (`commandes.editTotalInferieurAcomptesError`, vérifié dans
`validerEdition()` avant tout enregistrement — comparaison sur `ca` seul,
jamais `ca + livraison_frais`) — sinon le reste à payer masquerait
silencieusement un total réduit en dessous de ce qui est déjà encaissé.
Le total étant recalculé à partir des lignes réellement
présentes, changer les articles d'une commande avec acompte recalcule
d'emblée sa réservation de stock théorique (même mécanisme que ci-dessous,
rien de spécifique à coder).

**Commandes existantes : aucune rupture.** `paye_totalite` et `solde`
valent `false` par défaut pour toute commande déjà créée ; la migration
de refonte reporte une seule fois l'ancien comportement Mobile Money vers
`paye_totalite` (`update commandes set paye_totalite = true where
paiement_mode = 'mobile_money'`), avant même qu'aucune commande n'ait pu
avoir d'acompte — l'affichage « Déjà payé » des commandes déjà créées
reste donc identique après la migration. Seul changement cosmétique,
assumé et non spécifique à une commande donnée : le libellé de
`paiement_mode = 'livraison'` passe de « Paiement à la livraison » à
« Espèces » partout (`lib/i18n`), plus cohérent avec le vocabulaire
« Espèces/Mobile Money » désormais utilisé pour un acompte comme pour le
paiement complet d'une commande.

**Réservation : aucun nouveau mécanisme, la logique du stock théorique
déjà existante suffit.** Le stock théorique (stock réel − quantités des
`commande_lignes` dont la commande est `'en_attente'`, déjà calculé ainsi
dans `app/(app)/articles/page.js` et `app/(app)/nouvelle/page.js`) tient
déjà compte de **toute** commande en attente, avec ou sans acompte — une
commande réserve donc déjà ses articles dès sa création, l'acompte ne
fait que l'attester financièrement. « Réservée » (badge
`sb-badge-muted`, liste et détail d'une commande) n'est donc qu'une
étiquette posée sur une commande en attente qui a au moins un acompte
`'verse'`, pas un second calcul de stock. Annuler la commande la fait
sortir de `'en_attente'`, ce qui restitue le stock théorique
automatiquement par ce même calcul préexistant — rien à faire en plus
pour ça.

**Empêcher de réserver plus que le stock théorique disponible** :
`trg_verifier_stock_theorique_acompte` (trigger `before insert` sur
`commande_acomptes`, actif seulement pour un nouvel acompte `'verse'`)
reprend exactement ce même calcul de stock théorique, côté base de
données cette fois, pour chaque article de la commande concernée — si l'un
d'eux tombe déjà sous zéro (demande cumulée de toutes les commandes en
attente supérieure au stock réel), l'insertion est refusée avec un
message explicite, affiché tel quel côté app
(`commandes.acompteError`/`window.alert`). Sans verrou de ligne
(contrairement à `appliquer_cout_moyen_pondere()`, voir plus bas) : un
acompte est un geste humain ponctuel, jamais deux insertions concurrentes
en pratique sur la même commande — la simplicité l'emporte ici sur une
protection contre une course qui ne se produit pas dans l'usage réel.

**Livraison bloquée tant que non soldée** : si une commande a au moins un
acompte `'verse'` et que `commandes.solde` n'est pas encore `true`, le
bouton « Livré » (`app/(app)/commandes/[id]/page.js`) est désactivé, avec
un message indiquant le reste à payer — repris aussi en garde-fou direct
dans `marquerLivree()` au cas où. Une commande **sans aucun acompte**
garde exactement son comportement d'avant : rien ne bloque jamais sa
livraison, seul le stock réel insuffisant le fait déjà (inchangé). Une
fois soldée (voir « Solder la commande » plus haut — jamais seulement
reste à payer ≤ 0, qui ne suffit plus à elle seule depuis cette refonte),
la livraison redevient possible et déduit le stock réel normalement.

**Annulation** : `trg_rembourser_acomptes_a_annulation` (trigger
`after update` sur `commandes`, déclenché uniquement au passage vers
`'annulee'`) fait passer tous les acomptes `'verse'` de cette commande à
`'rembourse'` — automatiquement, sans choix à faire, sans toucher
`annulerCommande()` (`app/(app)/commandes/[id]/page.js`), qui reste un
simple `update` de `commandes.statut`. Un acompte `'rembourse'` n'est
jamais compté `'verse'` nulle part (reste à payer, badge « Réservée »,
ligne Trésorerie ci-dessous) : il n'est jamais comptabilisé en revenu.

### Date sur chaque ligne d'acompte (versé et remboursé)

`commande_acomptes.date_versement` (date de réception, `not null default
current_date`) existe depuis la migration d'origine
(`supabase-commande-acomptes-migration.sql`) : tous les acomptes déjà
enregistrés l'ont donc déjà — **aucune migration ni correction
rétroactive n'était nécessaire** pour l'afficher. Affichée en `jj/mm/aaaa`
sur chaque ligne, triée du plus ancien au plus récent (tri côté client,
l'ordre d'un embed Supabase n'étant pas garanti) : détail d'une commande
(`app/(app)/commandes/[id]/page.js`, colonne Date du tableau Acomptes),
récapitulatif de la nouvelle commande (`app/(app)/nouvelle/page.js`, date
du jour puisque l'acompte vient d'être saisi) et confirmation
imprimée/PDF (`components/Receipt.js`, voir ci-dessus). La page d'ajout
d'un acompte (`app/(app)/commandes/[id]/acompte/page.js`) reste un simple
formulaire de saisie sans historique à afficher — aucune liste n'y a été
ajoutée. Retours et Caisse n'affichent aucune ligne d'acompte individuelle
(seulement des agrégats) : rien à y dater.

Un acompte `'rembourse'` (voir « Annulation » ci-dessus) affiche en plus,
sous sa ligne, sa date de remboursement si elle est connue : nouvelle
colonne additive `commande_acomptes.rembourse_le timestamptz`
(`supabase-commande-acomptes-rembourse-le-migration.sql`), renseignée à
`now()` uniquement par `rembourser_acomptes_a_annulation()` à partir de
cette migration — jamais de date inventée pour l'historique. Un acompte
déjà remboursé avant cette migration garde `rembourse_le = null` et
n'affiche que « Remboursé », sans date.

**Comptabilité inchangée** : les acomptes ne touchent ni `commandes.ca`
ni `commandes.marge`, toujours figés à la création et comptabilisés
uniquement à `'livree'` (voir « Commandes : cycle de vie » ci-dessus) —
un acompte est un encaissement, jamais un revenu tant que la commande
n'est pas livrée. Dans la Trésorerie (`app/(app)/tresorerie/page.js`),
une carte informative « Acomptes en attente de livraison » (somme des
acomptes `'verse'` sur des commandes encore `'en_attente'`) s'affiche à
part des deux cartes CA total/Marge totale — jamais additionnée à l'un ou
l'autre.

**Confirmation de commande (PDF)** : `components/Receipt.js` reçoit
désormais `commande.acomptes` (le tableau brut, transmis par l'appelant —
`app/(app)/nouvelle/page.js`, `app/(app)/commandes/[id]/page.js` —
jamais pré-sommé), et en dérive lui-même `acompteVerse` par le même filtre
`statut === 'verse'` + `reduce` que partout ailleurs dans le code (aucun
calcul différent, seulement une étape plus tard). Une ligne « Acompte
versé (jj/mm/aaaa) » s'affiche pour **chaque** acompte `'verse'`, triés du
plus ancien au plus récent, puis **« Reste à payer (articles) »** — jamais mêlée aux
frais de livraison, voir le correctif ci-dessous. La ligne « Frais de
livraison (à payer à la livraison) » suit, seulement si
`commande.livraison_frais > 0` (absente pour une récupération en
boutique), puis la ligne finale **« Total à payer à la livraison » =
reste à payer des articles + frais de livraison**. Aperçu écran et
impression/PDF, à l'intérieur du même bloc totaux déjà protégé par
`break-inside: avoid` (`.sb-receipt-print-totals`, voir plus bas
« Confirmation de commande »), donc jamais coupé entre deux pages. Le
badge « Déjà payé » (désormais piloté par `paye_totalite`, voir section
suivante) reste géré séparément et inchangé : `paye_totalite` et un
acompte étant mutuellement exclusifs à la création comme à la
modification, les deux lignes « Acompte versé »/« Reste à payer
(articles) » ne s'affichent jamais pour une commande payée en totalité —
seule la ligne finale s'y affiche, à 0 + les frais de livraison éventuels.

### Bouton « Envoyer sur WhatsApp » sur la confirmation de commande

Dans l'aperçu avant impression de la confirmation (`components/
PrintPreviewModal.js`), un second bouton apparaît à côté de « Télécharger
en PDF » **uniquement** quand l'appelant passe `onPreparerLienWhatsapp`
(seul `components/Receipt.js` le fait — tout autre document imprimable de
Doka, stock/catalogue/trésorerie..., garde son pied de page à l'identique,
à toute largeur d'écran). `telechargerPagesEnPdf` (bouton « Télécharger en
PDF ») reste totalement inchangé.

**Version actuelle — lien public avec carte d'aperçu WhatsApp** (remplace
une version précédente qui téléchargeait le PDF sur l'appareil puis
demandait de le joindre à la main, sans aucun lien) :

1. Au clic, le PDF (même rendu que « Télécharger en PDF », assemblé à
   partir des mêmes pages déjà capturées pour l'aperçu, jamais recapturé)
   est déposé dans le bucket Storage **privé** `confirmations-pdf`, sous
   `<business_id>/<commande_id>.pdf` — un nouvel envoi remplace
   simplement l'ancien (upsert), jamais d'accumulation. Voir
   `lib/confirmationsPubliques.js` et `supabase-confirmations-publiques-
   migration.sql`.
2. Un lien public court est réutilisé (s'il existe déjà et n'est pas
   expiré pour cette commande) ou créé : table `confirmations_publiques`
   (`code` aléatoire ≥ 10 caractères, non séquentiel — `crypto.
   getRandomValues`, alphabet sans caractères ambigus —, `commande_id`,
   `business_id`, `pdf_path`, `expires_at` = +30 jours). RLS activée
   **sans aucune policy pour `anon`** : un visiteur public ne peut jamais
   lister/parcourir cette table directement, seule la boutique
   authentifiée gère ses propres lignes.
3. Le lien `doka.ci/c/<code>` est inséré dans le message, puis WhatsApp
   s'ouvre sur `https://wa.me/<numéro>?text=<message>` (ou
   `https://wa.me/?text=...` sans contact si le numéro est absent/
   invalide, avec un avis « Aucun numéro enregistré... »). **Jamais**
   `navigator.share` ici : un sélecteur de partage natif par-dessus
   ferait doublon avec l'ouverture de WhatsApp. La fenêtre `wa.me` est
   réservée **avant** le dépôt du PDF (avant le moindre `await`) pour
   rester rattachée à l'activation utilisateur du clic — seul moyen
   fiable de lui éviter un blocage une fois l'appel réseau terminé —,
   avec repli sur un second essai direct si elle est bloquée malgré tout.
   Garde anti-double-clic (`envoiWhatsapp`), état « Préparation du
   lien… » pendant l'opération, message d'erreur dédié en cas d'échec
   (`labelWhatsappErreur`) qui n'efface jamais l'aperçu déjà affiché.

**Page publique** (`app/c/[code]/page.js`, rendue côté serveur,
`export const dynamic = "force-dynamic"`) : volontairement hors du groupe
de routes `app/(app)` — le seul endroit de l'app qui impose une session
(son layout redirige vers `/login` si déconnecté ; ce projet n'a pas de
`middleware.js`, l'authentification y est un simple contrôle côté client)
— donc jamais concernée par cette redirection. Lit les données par
`lire_confirmation_publique(code)`, une fonction SQL **security
definer** paramétrée par un code exact uniquement (jamais une recherche/
un intervalle) — seul chemin de lecture publique, qui renvoie `null` à
la fois pour un code inconnu et pour un code expiré, **jamais de
distinction** entre les deux. Affiche logo + nom de la boutique (repli
sur le logo Doka, `parametres_globaux.logo_url`, si la boutique n'en a
pas), « Votre commande {numéro} est confirmée », un bouton de
téléchargement vers un **lien signé** de 10 minutes (`supabaseAdmin()`,
`lib/boutiqueApi.js` — seul moyen d'obtenir une URL temporaire vers un
fichier d'un bucket privé sans session) et un aperçu PDF en `<iframe>`
(« si possible » — un repli textuel reste affiché en dessous, le
téléchargement fonctionnant de toute façon indépendamment du rendu de
l'aperçu). `robots: { index: false, follow: false }` (noindex). Carte
Open Graph/Twitter (`og:title`, `og:description` = nom de la boutique,
`og:image` = logo, `og:url`, `og:type`) construite dans
`generateMetadata` ; `metadataBase` (nouveau, `app/layout.js`) permet de
déclarer `openGraph.url` en relatif. Code inconnu ou expiré : message
générique « Ce lien n'est plus disponible. Veuillez contacter la
boutique. », rendu en français fixe (comme `app/login/page.js` dans la
même situation : aucune boutique connue à ce stade pour en déduire une
langue) — jamais le texte d'une boutique ou d'une commande réelle.

**Nettoyage** : `app/api/cron/nettoyer-confirmations/route.js`, planifiée
quotidiennement (`vercel.json`, `CRON_SECRET` — même mécanisme que
`expiration-reminders`/`rapport-hebdo`) — lit les liens expirés, supprime
leurs PDF via l'API Storage (une suppression SQL directe de
`storage.objects` ne libère pas les octets), puis les lignes
`confirmations_publiques` correspondantes.

Numéro du client normalisé par `normaliserTelephoneWhatsApp()` (`lib/
format.js`), volontairement distincte de `toWhatsAppNumber()` déjà
utilisée pour le numéro de support de la boutique (toujours un numéro
ivoirien connu) : un numéro de client peut être local (10 chiffres,
format ivoirien 2021, 0 initial inclus → indicatif 225 ajouté), déjà
international (`+225`, `0033`...) ou étranger — jamais forcé sous
l'indicatif 225 dans ces deux derniers cas. Renvoie `null` (jamais un
numéro inventé) si le résultat ne ressemble à aucun numéro plausible.

Message pré-rempli entièrement construit via l'i18n (`receipt.
whatsappMessage`, fr/en, vouvoiement), court et chaleureux, **sans aucun
montant** (contrairement à une version intermédiaire de ce message) :
prénom du client (premier mot de `clients.nom`), numéro de commande, le
lien public, nom de la boutique, et une dernière phrase qui varie selon
`commande.livraison_type` (livraison vs récupération en boutique). Aucun
calcul, stock ou statut n'est recalculé ni modifié par ce bouton — un
PDF déposé en lecture seule, une ligne `confirmations_publiques`, rien
d'autre n'est écrit en base.

### Correctif : frais de livraison jamais mêlés à un acompte

Un acompte ne porte **que** sur le total des articles — les frais de
livraison restent toujours dus à la livraison, jamais avançables par un
acompte, quel que soit l'écran. Avant ce correctif, le reste à payer
(`resteAPayerCommande()`, `app/(app)/commandes/[id]/page.js`) et le
plafond de saisie d'un acompte (`totalDuSansAcompte`,
`app/(app)/nouvelle/page.js`) étaient calculés sur `commandes.ca +
commandes.livraison_frais` : un acompte pouvait donc, sans qu'aucun écran
ne le signale, couvrir par erreur une partie des frais de livraison —
et « Solder la commande » pouvait enregistrer un acompte supplémentaire
correspondant en réalité aux seuls frais restants, contaminant
`commande_acomptes` d'un montant qui n'était pas un acompte sur les
articles.

**Corrigé partout où ce calcul intervenait** (`resteAPayerArticles()`
remplace `resteAPayerCommande()`/`totalDuCommande()` —
`app/(app)/commandes/[id]/page.js` ; plafond de saisie basé sur `totalCa`
seul — `app/(app)/nouvelle/page.js` ; totaux de `components/Receipt.js`,
voir ci-dessus) : le reste à payer, le plafond de saisie d'un acompte (« Ajouter
un acompte » et à la création), le message d'erreur
(`nouvelle.acompteMontantInvalide`/`commandes.acompteMontantDepasseArticles`)
et la comparaison de `validerEdition()` (le total des articles ne peut
pas devenir inférieur aux acomptes déjà versés) ne portent désormais plus
que sur `commandes.ca`. **Un acompte égal au reste à payer des articles
solde désormais les articles** (montant autorisé jusqu'à l'égalité, pas
seulement strictement inférieur comme avant) : le bouton « Livré » se
débloque alors normalement via « Solder la commande » (mécanisme
persistant inchangé, voir plus haut), les frais de livraison restant dus
à la livraison comme dans n'importe quelle autre commande. La ligne
« Acomptes en attente de livraison » de la Trésorerie n'a nécessité aucun
changement de code : elle ne somme déjà que `commande_acomptes.montant`,
qui ne contenait de frais que par l'effet indirect du bug ci-dessus,
désormais impossible.

**Renfort côté base** (`supabase-acomptes-plafond-articles-migration.sql`,
après `supabase-acomptes-paye-totalite-migration.sql`) :
`trg_verifier_plafond_acompte_articles` (trigger `before insert` sur
`commande_acomptes`, même principe que `verifier_stock_theorique_acompte`
juste à côté) refuse toute insertion dont le cumul des acomptes `'verse'`
dépasserait `commandes.ca`, même via un appel direct à l'API REST qui
contournerait les deux écrans — en renfort des contrôles côté client
ci-dessus, jamais à leur place. Cette migration ne touche jamais
l'historique : un acompte déjà enregistré avant son exécution qui
dépasserait déjà le total de ses articles (signe que le bug ci-dessus
l'a laissé passer) n'est ni modifié ni signalé automatiquement — une
requête de diagnostic en lecture seule, incluse en commentaire en tête de
cette migration, permet de les repérer manuellement sans rien corriger
d'elle-même.

## Remise sur une commande, plafonnée par la marge

Dans le récapitulatif de Nouvelle commande (jamais ailleurs dans le
formulaire, et sans condition sur `module_achats_actif`) : un sélecteur
`%` / F CFA et un champ numérique, juste après la liste des articles.
Vide ou à 0, aucune remise. Un pourcentage porte sur le total de la
commande (articles + frais de livraison), converti en F CFA et arrondi
au franc le plus proche ; un montant en F CFA est pris tel quel. **Calcul
unique, partagé par tout l'écran** (`lib/commandeRemise.js`,
`calculerRemiseMontant()`) — aucune seconde implémentation du même calcul
ailleurs dans le code.

**Plafond : la remise doit rester strictement inférieure à la marge de la
commande** (marge calculée par Doka avant remise, cadeaux déjà déduits),
jamais à l'inverse. Dépassée, la validation est refusée par une alerte
qui ne révèle jamais le montant de la marge : « La remise est trop
élevée. Veuillez la réduire. » (`commandes.remiseTropElevee`). Le même
contrôle s'applique si une modification d'articles fait baisser la marge
en dessous d'une remise déjà saisie — à la création comme à la
modification des articles d'une commande existante
(`app/(app)/commandes/[id]/modifier/page.js`).

**Contrôlé à l'écran, puis en base** (`supabase-commande-remise-
migration.sql`) : `commandes.remise_type` (`'pourcentage' | 'montant'`,
`null` si aucune remise), `remise_valeur` (la saisie brute, pour
réafficher le pourcentage) et `remise_montant` (le montant en F CFA,
toujours recalculé et stocké), avec une contrainte `check` — `remise_montant
>= 0 et (= 0 ou < marge)` — revalidée par PostgreSQL à chaque `update`,
pas seulement à la création : c'est elle qui bloque, même via un appel
direct à l'API REST, toute remise devenue trop élevée après coup.
Commandes existantes inchangées (`remise_montant` à 0 par défaut).

**Modifiable depuis le détail de la commande** (bouton « Ajouter une
remise » / « Modifier la remise », nouvelle page dédiée
`/commandes/[id]/remise`, même structure que la page Acompte), **tant que
la commande n'est ni livrée ni annulée** — verrouillée après « Livré »,
comme le reste de la commande. Une commande de la boutique en ligne
(`commandes.source = 'boutique_en_ligne'`) reste en lecture seule : aucun
code supplémentaire n'a été nécessaire, le trigger existant
`verrouiller_commande_boutique_en_ligne()` refusait déjà toute
modification de ces commandes, remise comprise.

**Récapitulatif, détail, confirmation, aperçu avant impression, PDF, reçu
et bon de retour** (`components/ResumeCommandeTotaux.js`,
`components/Receipt.js`) : une ligne « Remise » (« Remise (−10 %) » si un
pourcentage a été saisi, « Remise » pour un montant direct) entre le total
des articles et les frais de livraison, visible uniquement si une remise
existe — rien d'autre ne change dans ces mises en page, aucun contenu
déplacé sur une autre page à l'impression. Le total dû au récapitulatif
(articles nets de remise + frais de livraison) se recalcule en direct ;
une remise égale aux frais de livraison ramène le total dû au seul
montant des articles. Le message de confirmation WhatsApp ne change pas.

**Traitement comptable, jamais de double compte** :

- `commandes.ca` et `commandes.marge` restent **bruts** partout où ils
  sont déjà utilisés par ligne de commande (tableaux d'articles, reste à
  payer, plafond d'acompte) — un acompte ne peut pas dépasser le total des
  articles **net** de remise, et « payée en totalité » crédite désormais
  les Acomptes en attente de ce montant net, pas du brut.
- À la livraison, la Caisse crédite la marge réelle de `marge − remise`
  (jamais la marge brute), et la dîme se calcule sur cette même marge
  nette — le fonds de roulement (coût de revient réel) ne change pas : il
  n'a jamais dépendu du prix de vente.
- **Seuls les totaux agrégés** (tuiles et graphiques du Dashboard et de la
  Trésorerie, totaux d'achats sur la fiche client et sa liste) déduisent
  la remise du CA et de la marge, exactement comme les frais de livraison
  en sont déjà exclus — jamais recomptés ailleurs, jamais soustraits deux
  fois. Les listes par commande (tableau des commandes, dernières
  commandes du Dashboard) continuent d'afficher le CA brut de cette
  commande, comme le « Total articles » partout ailleurs.
- **Retour d'articles** : le remboursement se calcule au prorata de la
  remise (`ratio net = (ca − remise) / ca` appliqué au montant brut de
  l'article rendu, arrondi), plafonné pour que le cumul des retours d'une
  commande ne dépasse jamais ce qui a été réellement payé pour ses
  articles. Le fonds de roulement perd le coût de revient des articles
  rendus, la marge réelle perd leur marge nette de remise (déjà calculée
  ainsi dans `retours.marge`), et la dîme de la commande se réajuste sur
  sa marge nette de remise moins les retours déjà effectués.

**Double clic sans impact stock** : la validation d'une commande ou d'une
remise reste protégée par les mécanismes déjà en place (bouton désactivé
pendant l'enregistrement, contrainte `check` côté base) — aucune écriture
de stock supplémentaire n'est liée à la remise elle-même.

## Commentaire sur une commande, visible sur la confirmation si choisi

Dans Nouvelle commande, une section « Commentaire » indépendante du reste
du formulaire (ne change rien au récapitulatif) : un champ de texte
multiligne facultatif (300 caractères maximum, compteur discret) et une
case « Afficher le commentaire sur la confirmation », décochée par
défaut et désactivée tant que le champ est vide — cocher la case ne fait
jamais apparaître de texte, et effacer le texte décoche automatiquement
la case. Deux colonnes additives sur `commandes` (`supabase-commande-
commentaire-migration.sql`) : `commentaire` (texte, nullable, 300
caractères maximum via une contrainte `check` revérifiée à chaque
`update`) et `commentaire_visible` (booléen, faux par défaut) — avec une
seconde contrainte interdisant qu'il soit vrai sans commentaire réel
(texte non vide une fois les espaces retirés), pour ne jamais laisser une
commande « visible » sans aucun texte à montrer. Aucune autre table ni
aucun calcul financier (CA, marge, caisse, dîme, retours) n'est concerné :
une note d'affichage pure.

**Modifiable depuis le détail de la commande** (bouton « Ajouter un
commentaire » / « Modifier le commentaire », nouvelle page dédiée
`/commandes/[id]/commentaire`, même structure que les pages Acompte et
Remise) tant que la commande n'est ni livrée ni annulée — un garde côté
écran, puisque rien n'empêche par ailleurs de corriger une note interne
après livraison au niveau base (contrairement à la remise, un commentaire
n'a aucun effet sur un montant). Le détail affiche systématiquement le
commentaire (ou « Aucun commentaire. ») accompagné d'un badge rappelant
sa visibilité actuelle sur la confirmation. Une commande de la boutique en
ligne (`commandes.source = 'boutique_en_ligne'`) reste en lecture seule :
aucun code supplémentaire n'a été nécessaire, le trigger existant
`verrouiller_commande_boutique_en_ligne()` refusait déjà toute
modification de ces commandes, commentaire compris.

**Affiché sur la confirmation, l'aperçu avant impression et le PDF**
(`components/Receipt.js`) uniquement si `commentaire_visible` est vrai et
le commentaire non vide : un encadré « Commentaire » sous les totaux et
les cadeaux offerts, au-dessus du tampon « Confirmée » (« Propulsé par
Doka » restant toujours le tout dernier élément) — visible seulement
quand ces deux conditions sont réunies, rien d'autre ne change dans ces
mises en page. Jamais sur le bon de retour, ni dans le message WhatsApp de
confirmation (tous deux inchangés). Le texte est rendu comme un simple
enfant JSX (jamais `dangerouslySetInnerHTML`) : React l'échappe
automatiquement, aucun HTML n'y est jamais interprété ; `white-space:
pre-wrap` conserve les retours à la ligne saisis, et l'encadré est protégé
par `sb-pdf-no-split` comme les autres blocs de ce document, jamais coupé
entre deux pages. Document toujours blanc à texte sombre, indépendant du
mode sombre de l'app, comme le reste de cette mise en page.

## Mode de paiement vs payé en totalité : deux informations distinctes

`commandes.paiement_mode` (`'livraison' | 'mobile_money'`, libellé
« Espèces » | « Mobile Money » — voir `smartbiz-schema.sql` pour la
colonne, `lib/i18n` pour le libellé actuel) décrit uniquement **le moyen
de paiement choisi**, plus jamais si la commande est réglée. Avant la
refonte des acomptes (voir section précédente), choisir Mobile Money
suffisait à lui seul à marquer la commande « Déjà payé » — mélangeant le
moyen de paiement et le fait d'être payé, et empêchant de représenter un
Mobile Money non encore réglé. Une colonne booléenne dédiée,
**`commandes.paye_totalite`**, portée par une case à cocher explicite
« Payé en totalité » (`app/(app)/nouvelle/page.js` à la création,
`app/(app)/commandes/[id]/page.js` à la modification — jamais disponible
pour une commande qui a déjà un acompte, voir section précédente), porte
désormais seule cette information : cochée, **seuls les frais de
livraison restent dus à la livraison** (articles déjà réglés, quel que
soit le moyen de paiement) ; décochée (le cas par défaut, y compris en
Mobile Money), le total complet (articles + livraison) reste dû comme
pour n'importe quelle commande non réglée. Sans cette distinction, tous
les résumés chiffrés de commande affichaient le même « Total à payer »
quel que soit le mode, laissant croire à tort qu'un article réglé par
Mobile Money restait dû à la livraison — et, après la refonte, l'inverse
aurait été vrai sans `paye_totalite` : un Mobile Money non réglé aurait
semblé payé du seul fait du moyen de paiement choisi.

**`components/ResumeCommandeTotaux.js`** : bloc de résumé (Total
articles / Frais de livraison / Total à payer / Marge réelle estimée)
réutilisé par les 3 endroits qui l'affichent côté écran — Nouvelle
commande (`app/(app)/nouvelle/page.js`), modification et consultation
d'une commande existante (`app/(app)/commandes/[id]/page.js`, les deux)
— prend désormais un booléen `dejaPaye` explicite (plus un `paiementMode`
dont il aurait fallu déduire la règle lui-même), passé par chacun des
3 appelants depuis `paye_totalite` (`commande.paye_totalite` en
consultation, l'état local de la case à cocher en création/modification)
— pour que la règle ne soit écrite qu'une seule fois plutôt que dupliquée
avec un risque de divergence. `dejaPaye` vrai : la ligne « Total
articles » porte un badge « Déjà payé » (`sb-badge sb-badge-emerald`,
theme-aware — ces 3 pages restent sensibles au mode sombre, contrairement
à `components/Receipt.js` ci-dessous) à côté du montant, et la ligne
« Total à payer » devient « Total à payer à la livraison », dont la
valeur se limite aux frais de livraison (0 si récupération en boutique).
`dejaPaye` faux : rien ne change par rapport au comportement historique
« paiement à la livraison ».

`components/Receipt.js` (aperçu écran de la confirmation + version
imprimée/PDF, voir section suivante) applique la même règle séparément,
avec sa propre mise en page et sa propre source (`commande.paye_totalite`,
transmis par l'appelant comme tout le reste de la commande affichée ici —
jamais recalculé par ce composant) : la ligne « Total articles » est
nouvelle sur l'aperçu écran (jusque-là seul un total général
articles+livraison apparaissait, sans détailler la part déjà réglée),
déjà présente sur la version imprimée. Badge « Déjà payé » à couleurs
figées (`DejaPayeBadge`, même principe que `CadeauBadge` déjà dans ce
fichier pour les cadeaux offerts — jamais `var(--emerald)`/`var(--emerald-bg)`,
qui suivraient le mode sombre de l'app alors que ce composant reste
toujours sur fond blanc, écran comme impression).

## Confirmation de commande : mise en page d'origine, multi-page sans coupure

**Mise en page aérée d'origine, sans exigence de tenir sur une seule
page** : la version imprimée/PDF (`components/Receipt.js`, bloc
`.sb-receipt-print`) reprend l'agencement spacieux du design initial —
miniature photo par article (`articles.image_url`, avec repli sur une
icône générique si absente), champ e-mail du client, deux `<table>`
distinctes pour les articles vendus et les cadeaux offerts (chacune avec
son propre `<thead>`), et le tampon « CONFIRMÉE » en gros encart pivoté
avec bordure — après une tentative de compaction extrême pour tenir sur
une seule page A4, jugée trop dense et abandonnée sur demande. Une
commande avec beaucoup d'articles peut légitimement s'étaler sur 2 pages
ou plus ; ce qui compte n'est pas le nombre de pages mais que la mise en
page reste propre d'une page à l'autre (voir plus bas).

**Aucun emoji dans le document imprimé/PDF** (🎁, ✅...) — jamais un
symbole graphique, seulement du texte : « CADEAUX OFFERTS » (titre de la
seconde table) et « Offert » (à la place du prix, dans sa dernière
colonne) en toutes lettres. Ce choix ne concerne que cette version
imprimée/PDF : l'aperçu à l'écran (fenêtre modale ouverte avant
impression/téléchargement) garde ses emojis (`receipt.cadeauxTitle`,
`CadeauBadge`) — deux clés i18n dédiées
(`receipt.cadeauxTitrePrint`, `receipt.offertPrint`) portent la version
sobre utilisée uniquement dans `.sb-receipt-print`, sans toucher aux
textes déjà affichés ailleurs. Même principe pour le tampon : la mention
« CONFIRMÉE » (`receipt.stampConfirmee`) n'a jamais repris le ✓ qu'elle
portait à l'origine, seulement l'encart pivoté a été restauré.

*(Paragraphe devenu partiellement obsolète — voir la section « Aperçu
avant impression, cadeaux en carrés et tampon placé intelligemment » plus
bas : la seconde table « CADEAUX OFFERTS » a été remplacée par des
carrés, `CadeauBadge` et la modale compacte d'aperçu à l'écran ont été
retirés au profit d'une modale d'aperçu commune à tous les documents de
l'app, et le tampon « CONFIRMÉE » n'est plus niché dans
`.sb-receipt-print` pour l'aperçu/le PDF — seulement pour l'impression
native (Ctrl+P), qui garde la mise en page décrite ici.)*

**Jamais de ligne ou de bloc coupé entre deux pages** — la seule
contrainte de mise en page conservée de la tentative de compaction :
`break-inside: avoid` (+ l'équivalent legacy `page-break-inside: avoid`)
est appliqué à chaque `<tr>` de `.sb-receipt-print-table` (les deux
tables, vendus et cadeaux), ainsi qu'aux blocs `.sb-receipt-print-info`
(infos client/livraison), `-totals` et `-stamp`. Contrairement au bug du
catalogue (voir plus bas, section « Impression du catalogue »), cette
règle fonctionne ici de façon fiable : un `<tr>` est un enfant natif d'un
`<table>`, dont la fragmentation à l'impression est bien supportée par
les navigateurs — pas un enfant de `display: grid` ou `flex`, où
`break-inside: avoid` est ignoré silencieusement par le moteur
d'impression de Chromium. Le titre « CADEAUX OFFERTS » (un `<p>` juste
avant sa table) porte en plus `break-after: avoid` (+
`page-break-after: avoid`) pour ne jamais rester seul en bas d'une page
pendant que sa table bascule sur la suivante. **En-tête cohérent sur les
pages suivantes** : le `<thead>` de chaque `.sb-receipt-print-table` se
répète nativement en haut de chaque page que la table déborde à
l'impression dans Chromium, sans CSS supplémentaire — un lecteur retrouve
toujours les en-têtes de colonnes même sur une page de continuation.

Vérifié avec un scénario volontairement surchargé (14 articles vendus +
3 cadeaux offerts, de quoi garantir un document sur 2 pages) : mise en
page aérée avec photos, e-mail, deux tables distinctes et tampon en
encart pivoté bien présents, aucune ligne ni bloc coupé en plein milieu
d'une page, `<thead>` répété correctement en haut de la page suivante —
confirmé en générant un vrai PDF multi-page (Playwright `page.pdf()`)
plutôt qu'en jugeant seulement au visuel écran, qui ne montre pas la
pagination.

**Correctif — tampon coupé entre deux pages à l'impression mobile**
(`.sb-receipt-print-stamp`) : `break-inside: avoid` ne protège que la
boîte de **mise en page** de cet élément, laquelle ignore tout
`transform` — le tampon pivoté (`transform: rotate(-6deg)` sur le `span`
intérieur) déborde visuellement de cette boîte non pivotée. Mesuré
précisément (Playwright, `getBoundingClientRect()` en émulant
`@media print`) : une boîte non pivotée de 52px de haut contient un
tampon dont l'empreinte visuelle une fois pivoté atteint 73px, soit ~10,6px
de débordement de chaque côté — exactement la zone qui pouvait se
retrouver du mauvais côté d'un saut de page malgré `break-inside: avoid`,
un angle mort que le scénario de vérification ci-dessus (desktop, sans
mesure du débordement visuel du `transform`) ne pouvait pas révéler, et
plus susceptible de se manifester sur les moteurs d'impression/export PDF
mobiles (déjà moins fiables sur `@page`, voir plus bas « Impression du
catalogue »). Corrigé en ajoutant `padding: 20px 0` à
`.sb-receipt-print-stamp` (répartis depuis l'ancien `margin-bottom: 40px`,
devenu `margin-bottom: 20px` — espacement total inchangé avant le pied de
page) : la boîte protégée par `break-inside: avoid` encadre désormais
largement l'empreinte visuelle pivotée (mesuré après correctif : boîte de
92px contenant un tampon de 73px, marge de ~9,4px de chaque côté). Même
principe que le regroupement de `.sb-catalogue-card` par 6
(`.sb-catalogue-page-group`) plus bas — protéger le bon conteneur plutôt
que l'élément visuel lui-même — mais ici pour un débordement de
`transform` plutôt que de flux normal.

**Partage direct par WhatsApp (PDF joint)** : capture `.sb-receipt-print`
(déjà stylé pour l'A4) et renvoie un vrai fichier PDF plutôt qu'une simple
invite d'impression navigateur. Le bloc est normalement `display: none` à
l'écran ; une classe le rend temporairement mesurable le temps de la
capture. Les styles visuels du reçu (`.sb-receipt-print-header`, `-table`,
`-totals`...) sont volontairement en dehors de `@media print` — une
capture déclenchée par clic n'est pas une impression réelle, des règles
scopées à `@media print` ne s'appliqueraient pas à ce moment-là ; seul
l'affichage (`display`) reste conditionnel, soit par une vraie impression,
soit par cette classe. *(Mécanisme réécrit depuis — voir la section
« Export PDF : mode sombre, bouton unique, téléchargement mobile fiable,
bordures du tableau » plus bas pour le détail actuel : `jsPDF.html()`
abandonné pour un bug qui rendait le PDF illisible, classe renommée
`.sb-pdf-export-capture` et partagée avec les autres exports PDF de
l'app.)*

**Bouton « Envoyer par WhatsApp » retiré** : partageait le PDF via le
menu de partage natif du téléphone (`navigator.canShare({ files: […] })`)
quand disponible, avec un repli en message texte pré-rempli vers `wa.me`
sinon — mais tant que ce partage natif était disponible (la quasi-totalité
des téléphones récents, Android Chrome et iOS Safari inclus), le bouton
**Télécharger le PDF** restait cette fois masqué
(`{!canShareFiles && (...)}`), laissant le partage WhatsApp comme seul
chemin vers le PDF sur mobile. Si la personne annulait le menu de partage
(`AbortError`, explicitement avalé sans message) ou que WhatsApp n'était
simplement pas installé, rien ne se passait, sans aucun message
d'erreur — exactement le symptôme « le bouton Télécharger ne déclenche
plus rien » rapporté depuis un téléphone. **Télécharger le PDF**
(`telechargerPdf()`) est devenu le **seul** bouton principal à ce
moment-là et restait **toujours affiché**, sur ordinateur comme sur
téléphone — plus de condition `canShareFiles`, plus de dépendance au
partage natif ni à WhatsApp. `envoyerWhatsApp()`, l'état `canShareFiles`
et les clés i18n
`receipt.envoyerWhatsApp`/`whatsappMessage`/`whatsappLivraisonLine`
(devenues inutilisées) ont été retirés ; `toWhatsAppNumber` reste exporté
par `lib/format.js`, toujours utilisé par le contact support
(`app/(app)/aide/page.js`, `components/FooterSupport.js`), sans rapport
avec ce composant. *(Un second bouton, « Imprimer / Télécharger en PDF »
— repli sur `window.print()` — avait ensuite été réintroduit à côté dans
un cycle ultérieur, sans mise à jour de ce paragraphe ; retiré à son tour
depuis, voir la section « Export PDF... » plus bas — la modale n'a
aujourd'hui de nouveau qu'un seul bouton, « Télécharger en PDF ».)*

Nécessite `jspdf`/`html2canvas` (ajoutés à `package.json`) — voir la
section « Export PDF... » plus bas pour l'implémentation actuelle
(`lib/pdfExport.js`), partagée avec les autres exports PDF de l'app.

## Export PDF : mode sombre, bouton unique, téléchargement mobile fiable, bordures du tableau

Quatre correctifs distincts sur la confirmation de commande
(`components/Receipt.js`), étendus au stock, au catalogue et à la
trésorerie dès qu'ils partagent le même mécanisme (`lib/pdfExport.js`,
nouveau fichier qui centralise désormais toute génération/tout
téléchargement de PDF de l'app, plutôt que de dupliquer cette logique dans
chaque page).

*(Section devenue partiellement obsolète dans ses détails d'implémentation
— voir « Aperçu avant impression, cadeaux en carrés et tampon placé
intelligemment » plus bas : `exporterPdf()` et le cache plein écran qu'il
posait pendant la capture ont été retirés ; chaque document ouvre
désormais une modale d'aperçu commune (`components/PrintPreviewModal.js`)
avant tout téléchargement, dont l'overlay joue lui-même ce rôle de cache.
Les correctifs eux-mêmes (mode sombre, bouton unique, Safari/mobile,
bordures) restent tous valables et décrits fidèlement ci-dessous.)*

**1. Mode sombre de l'aperçu à l'écran.** La modale (`.sb-card`, fond
blanc forcé en style inline) laissait `color` hériter de `.sb-root`
(`var(--ink)`) — clair par défaut, mais devenant la teinte claire du mode
sombre (`:root[data-theme="dark"]`) sur ce fond resté blanc : nom de la
boutique, n° de commande, date, client, livraison, paiement, lignes
d'article et total quasiment illisibles dès que la boutique a activé le
mode sombre. Un document de type « papier » doit garder ses propres
couleurs fixes, jamais celles du thème de l'app. Corrigé par une nouvelle
classe `.sb-receipt-preview` (`app/globals.css`), posée à côté de
`.sb-card` sur la modale, qui fixe `background: #fff` et `color: #2e2c2b`
en dur (jamais via `var(...)`) — même principe déjà appliqué à
`.sb-receipt-print`, sa version imprimée/PDF. Toutes les valeurs déjà
codées en dur sur des `span` individuels (`#6B6A63`, `#A6A29D`...)
restaient inchangées et correctes ; seul le texte sans couleur explicite
en profitait implicitement. Vérifié avec Playwright : couleurs calculées
(`getComputedStyle`) identiques en mode clair et en mode sombre
(`rgb(255, 255, 255)` / `rgb(46, 44, 43)`).

**2. Un seul bouton.** La modale avait deux boutons : « Télécharger le
PDF » (`sb-btn-primary`, téléchargement réel par Blob) et « Imprimer /
Télécharger en PDF » (`sb-btn-ghost`, `window.print()` — voir point 3
pour pourquoi ce second chemin ne réglait de toute façon rien de fiable
sur mobile). Le second bouton est retiré ; le premier, reformulé
« Télécharger en PDF », reste seul et utilise déjà `.sb-btn-primary`
(`background: linear-gradient(135deg, var(--accent), var(--accent-deep))`,
`color: #fff`) — la couleur de thème de la boutique, jamais une couleur
fixe, et déjà lisible dans les deux modes puisque `--accent`/`--accent-deep`
ne sont volontairement pas redéfinies par `:root[data-theme="dark"]` (voir
plus haut, section Mode sombre). `Printer` (icône) et les clés i18n
`receipt.imprimerPdf` (les quatre langues/namespaces concernés) retirés ;
`receipt.pdfError` reformulé sans mentionner ce bouton disparu.

**3. Téléchargement qui ne fonctionnait pas sur téléphone — cause exacte
et correctif.** Trois causes distinctes identifiées, cumulées :

   a. **Le PDF généré était corrompu** — pages blanches, `jsPDF.html()`
      (qui délègue à `html2canvas` en interne) produisait un fichier
      illisible (`pdftoppm`/le lecteur PDF natif de Chromium montrent 7
      pages blanches pour un reçu de 3 articles) avec la version 4.2.1 de
      jsPDF utilisée par l'app — reproduit aussi bien avec l'ancien
      positionnement hors écran (`left: -9999px`) qu'avec un nouveau,
      donc un bug de la bibliothèque elle-même, pas de ce composant, mais
      qui rendait tout téléchargement inutile depuis la création de cette
      fonctionnalité, **sur ordinateur comme sur téléphone** — jamais
      remarqué faute d'avoir jamais rouvert le fichier réellement produit
      (le screenshot de la modale ou « un téléchargement se déclenche »
      ne suffisent pas à le révéler). Corrigé en abandonnant
      `pdf.html()` : `lib/pdfExport.js` pilote `html2canvas` directement
      (un seul appel, un seul vrai canevas) puis découpe ce rendu en
      pages A4 à la main avec la primitive la plus simple de jsPDF
      (`pdf.addImage()`, une tranche du canevas par page) — jamais une
      ligne/un bloc protégé (voir point 4) coupé entre deux pages, grâce
      à une classe `sb-pdf-no-split` posée sur chaque zone à préserver
      (lignes du tableau, bloc client/livraison, totaux, tampon pour le
      reçu ; chaque fiche pour le catalogue), dont les coordonnées
      ajustent la découpe candidate quand elle tomberait en plein milieu.
   b. **Safari (bureau et iOS) ne déclenche pas de façon fiable un vrai
      téléchargement** pour une URL `blob:` via `<a download>` — il ouvre
      le fichier dans son lecteur intégré au lieu de l'enregistrer, selon
      la version. Chrome (Android comme bureau) n'a pas ce problème.
   c. **Safari lie l'autorisation d'ouvrir une fenêtre/de naviguer à
      l'activation utilisateur du clic d'origine** — un seul `await` avant
      d'agir (la génération du PDF prend facilement 300ms à plusieurs
      secondes) suffit à la lui faire perdre, l'action échouant alors
      silencieusement. Chrome tolère un délai nettement plus long.

   Stratégie retenue dans `exporterPdf()` (`lib/pdfExport.js`), dans
   l'ordre : l'API Web Share avec fichiers quand le navigateur la
   supporte (`navigator.canShare({ files: […] })` — iOS Safari et Chrome
   Android la supportent tous les deux pour un PDF, elle délègue au
   sélecteur natif du téléphone et contourne b. et c. à la fois) ; sinon,
   sur Safari spécifiquement (détecté sans dépendre de `canShare`, par
   user-agent — `estSafari()`, qui exclut explicitement Chrome/Firefox
   pour iOS, eux aussi sous WebKit par obligation du système mais sans ce
   problème), une fenêtre `window.open('', '_blank')` ouverte **avant tout
   await**, repointée vers le PDF (`location.href`) une fois prêt — une
   fois ouverte, la rediriger plus tard ne redemande pas l'activation
   utilisateur, seule l'ouverture l'exigeait ; sinon (Chrome, Firefox...),
   le téléchargement direct par `<a download>`, qui fonctionne très bien
   chez eux même après un await. Un cache plein écran (`position: fixed;
   inset: 0`, créé en JS, jamais visible plus d'un instant) couvre l'écran
   pendant la génération, nécessaire parce que l'élément à capturer doit
   rester dans la fenêtre visible (voir point suivant) plutôt que
   positionné hors écran.
   d. **Élément à capturer positionné hors écran** (`left: -9999px`) :
      Safari/WebKit est connu pour ne pas peindre de façon fiable un
      élément aussi loin de la fenêtre visible, ce qui pouvait rendre une
      capture `html2canvas` vide ou tronquée sur iPhone/iPad (contrairement
      à Chrome, plus tolérant) — cause plausible, non confirmée
      isolément faute d'un vrai moteur WebKit dans ce bac à sable (voir
      limite de vérification plus bas), mais corrigée par précaution en
      même temps que a. : l'élément reste désormais dans la fenêtre
      visible (classe commune `.sb-pdf-export-capture`), cachée par le
      cache plein écran du point précédent plutôt que par un
      positionnement hors écran.

   **Piège rencontré en corrigeant d et étendant le mécanisme au
   catalogue** : `.sb-pdf-export-capture` ne fixait d'abord que la
   position, jamais la largeur de l'élément capturé. Sans largeur forcée,
   l'élément prend celle de son conteneur ambiant (toute la fenêtre, pour
   une grille comme celle du catalogue, qui n'a pas de `max-width` propre
   contrairement au reçu/stock/trésorerie) — alors que `html2canvas` simule
   de son côté une fenêtre de 178mm (`windowWidth`) pour le rendu capturé.
   Deux mises en page différentes, avec des hauteurs de ligne/fiche
   différentes : les coordonnées des zones protégées (`sb-pdf-no-split`,
   lues sur l'élément tel qu'affiché à l'écran) ne correspondaient plus à
   rien dans le canevas réellement capturé, et des fiches de catalogue se
   retrouvaient malgré tout coupées en deux entre les pages 1 et 2 (repéré
   en testant concrètement le PDF obtenu, pas en relisant le code).
   Corrigé en ajoutant `width: 178mm !important` à `.sb-pdf-export-capture`
   — le reçu/stock/trésorerie y échappaient par chance, déjà contraints à
   178mm par leur propre `max-width`, mais seulement sur un écran assez
   large pour l'atteindre ; un vrai téléphone, plus étroit que 178mm,
   aurait exposé le même problème pour eux aussi.

**4. Décalage de bordure dans le tableau d'articles du PDF.** La bordure
sous la cellule photo+nom ne descendait pas à la même hauteur que les
colonnes Prix unitaire/Quantité/Sous-total. `.sb-receipt-print-table`
posait la bordure indépendamment sur chaque `<td>` (`border-collapse:
collapse`) — une cellule haute (miniature 34px) et des cellules de texte
(une seule ligne de chiffres) partent de hauteurs intrinsèques
différentes, que le moteur de capture (`html2canvas`) ne réaligne pas de
façon fiable sur la hauteur commune de la ligne comme le fait un
navigateur à l'écran. Corrigé en portant la bordure sur le `<tr>`
lui-même (`.sb-receipt-print-table tbody tr { border-bottom }`, une seule
fois par ligne, jamais recalculée séparément par cellule) et en ajoutant
`vertical-align: middle` à toutes les cellules — vérifié visuellement sur
un vrai PDF généré (reçu court et reçu de 40 articles sur 4 pages) :
bordures alignées sur toute la largeur de chaque ligne, y compris la
ligne « Total articles »/« Total à payer à la livraison » (déjà correcte,
hors tableau — simples `<div>` en `flex`, aucun risque de ce décalage).

**Étendu au stock, au catalogue et à la trésorerie** : ces trois pages
reposaient uniquement sur `window.print()` (bouton « Imprimer / PDF »),
sans bouton de téléchargement réel — reformulés « Télécharger en PDF »,
ils passent désormais par le même `exporterPdf()`. Stock et trésorerie
disposaient déjà d'un bloc `.sb-stock-print`/`.sb-tresorerie-print`
dédié (portail dans `<body>`, invisible à l'écran) mais stylé entièrement
à l'intérieur de `@media print` — inutilisable pour une capture
déclenchée par clic (même raison que pour le reçu, voir plus haut) ; ces
règles ont été sorties de `@media print` vers le niveau racine, à
l'identique du reçu, `@media print` ne gardant plus que le simple
basculement d'affichage pour une impression native (Ctrl+P) encore
possible par ailleurs. Le tableau du stock partage la même colonne photo
que le reçu, donc le même correctif de bordure (point 4). Le catalogue,
lui, n'avait pas de bloc dédié : sa mise en page imprimée réutilise la
grille déjà affichée à l'écran, reflowée uniquement par `@media print`
(voir section « Catalogue » plus haut, qui reste exacte pour l'impression
native) — une classe `.sb-catalogue-print-mode`, appliquée temporairement
en plus de `.sb-pdf-export-capture` sur un nouveau wrapper englobant le
bandeau boutique + la grille (jamais les boutons/filtres, qui restent
hors de ce wrapper), reproduit la même mise en page (3 colonnes, nom
tronqué sur 3 lignes) sans dépendre de `@media print`. Contrairement au
regroupement par 6 fiches/page pensé pour la pagination native
(`.sb-catalogue-page-group`, `break-after: page` — conservé, inchangé,
pour Ctrl+P), l'export PDF ne regroupe plus par 6 : `lib/pdfExport.js`
découpe lui-même les pages au pixel près sans jamais couper une fiche
(`sb-pdf-no-split` sur chaque `.sb-catalogue-card`), avec un nombre de
fiches par page naturellement variable selon l'espace restant plutôt
qu'un nombre fixe pensé pour un moteur de pagination différent.

**Limite de vérification dans ce bac à sable** : seul Chromium est
installé (pas de binaire Safari/WebKit ni d'appareil Android/iOS réel).
Vérifié avec Playwright/Chromium headless : génération réelle d'un PDF
(reçu court, reçu de 40 articles sur 4 pages, catalogue de 20 articles
sur 3 pages) relu avec `pdftoppm` et le lecteur PDF natif de Chromium —
contenu complet, correctement paginé, aucune ligne/fiche coupée, bordures
alignées ; couleurs de la modale en mode clair/sombre ; et, avec un
user-agent Safari iOS simulé (moteur de rendu toujours Chromium — un
user-agent ne change pas le moteur, seulement ce que `navigator.userAgent`
rapporte) et l'API Web Share désactivée de force, que le chemin « fenêtre
réservée avant tout await » s'exécute bien sans erreur et aboutit à une
URL `blob:` dans cette fenêtre. Ce qui reste non vérifiable ici : le
comportement réel d'un Safari/WebKit authentique (ouverture inline du PDF
plutôt que téléchargement forcé, fenêtre de partage native) et tout
appareil Android/iOS physique.

## Aperçu avant impression, cadeaux en carrés et tampon placé intelligemment

Trois changements regroupés, tous construits sur le même refactor de
`lib/pdfExport.js` : plus aucun PDF de l'app ne se télécharge ou ne
s'imprime directement au clic d'un bouton — le clic ouvre d'abord un
aperçu commun, qui montre le document tel qu'il sera réellement produit.

**Une seule source de rendu pour l'aperçu et le PDF téléchargé.**
`capturerPages(el, { stampElement })` (nouvelle fonction, remplace
l'ancien `genererPdfBlob()`) sépare ce qui était avant une seule fonction
en deux étapes : elle capture `el` par `html2canvas` puis le découpe en
pages A4 (même logique de zones protégées `.sb-pdf-no-split` et d'en-tête
répété `.sb-pdf-repeat-header` qu'avant, inchangée), et renvoie un tableau
de `<canvas>` autonomes — un par page — plutôt que directement un `Blob`
PDF. `assemblerPdfDepuisPages(pages, pxParMm)` fait ensuite le seul travail
qui reste à `jsPDF` : coller chaque canvas déjà découpé sur une page A4.
`components/PrintPreviewModal.js` affiche ces mêmes `<canvas>` directement
dans le DOM (jamais une copie via `toDataURL`, jamais un second rendu) ;
son bouton « Télécharger en PDF » appelle `telechargerPagesEnPdf()`, qui
assemble ces pages déjà capturées en PDF et le télécharge/le partage —
aucune nouvelle capture `html2canvas` à ce moment-là. Aperçu et PDF
proviennent donc strictement des mêmes pixels, par construction : aucune
version séparée qui pourrait diverger.

**`components/PrintPreviewModal.js`**, le composant d'aperçu commun :
modale (`.sb-modal-overlay` + une carte dédiée, même idiome que
`ConfirmDialog.js`) qui, à l'ouverture (`open` passe à `true`), appelle
`getElement()` (le bloc d'impression de la page appelante, préparé/rendu
visible exactement comme avant pour `html2canvas` — chaque appelant garde
cette responsabilité, voir `onCaptured` ci-dessous) puis `capturerPages()`,
et affiche chaque page obtenue dans un cadre blanc au ratio A4 (`210/297`,
`PAGE_WIDTH_MM`/`PAGE_HEIGHT_MM` désormais exportées par `lib/pdfExport.js`
pour cet usage), avec une étiquette « Page X / Y » (`common.pageSur`,
réutilisée telle quelle) sous chacune. Cette zone d'affichage
(`.sb-print-preview-body`, fond `#e8e6e2` fixe) et chaque page
(`.sb-print-preview-page`, fond `#fff` fixe) restent toujours couleur
papier, en dur, jamais via `var(--card)`/`var(--ink)` — indépendantes du
thème clair/sombre de l'app, comme tous les documents imprimés déjà
listés plus haut dans ce fichier ; seule la carte de la modale elle-même
(en-tête, pied avec les boutons) suit le thème, comme une modale
ordinaire. Deux boutons seulement, jamais plus : « Télécharger en PDF »
(`.sb-btn-primary`) et « Fermer » (`.sb-btn-ghost`) — aucun doublon, même
règle que pour la modale du reçu avant ce changement. Largeur de la carte
`min(680px, 92vw)` : réduite à la largeur de l'écran sur téléphone (zoom
tactile natif, aucune mécanique dédiée nécessaire — `app/layout.js` ne
définit aucune balise `viewport` personnalisée qui l'empêcherait),
centrée sur ordinateur, avec défilement vertical dans les deux cas.
Options propres à un document (`renderOptions`, JSX fourni par
l'appelant) et `dependencies` (tableau de valeurs qui, en changeant
pendant que l'aperçu est ouvert, déclenchent une nouvelle capture) pour
les cas comme la case « Afficher le stock » de la fiche d'inventaire
ci-dessous, voir le détail dans ce fichier. `getStampElement` (optionnel)
transmet le tampon de la confirmation de commande séparément, voir plus
bas. `labelErreur` accepte un texte fixe ou une fonction `(err) => texte`,
pour garder la formulation déjà en place par page (« Impossible de
générer le PDF du stock : {message} », etc.) plutôt qu'un message
générique imposé par le composant commun.

**Documents qui passent désormais par cet aperçu** : confirmation de
commande (`components/Receipt.js`, y compris la réimpression depuis
`/commandes/<id>`, qui réutilise ce même composant), stock
(`/articles`), catalogue (`/catalogue`), trésorerie (`/tresorerie`),
réception d'achats (`/achats/<id>`), fiche d'inventaire et rapport
d'écarts (`/inventaire/<id>`, deux documents distincts, chacun sa propre
modale). Le rapport « Revenus Doka » de l'Administration (voir plus bas)
n'en fait volontairement pas partie : il n'imprime que par `window.print()`
natif, sans génération de PDF téléchargeable — une mécanique entièrement
différente, hors du périmètre demandé pour ce changement. La page Clients
ne gagne aucun nouveau document PDF à cette occasion non plus — elle
n'avait jusqu'ici qu'un export Excel, resté tel quel.

**`exporterPdf()` et le cache plein écran qu'il posait pendant la
capture ont été retirés**, devenus sans appelant une fois chaque page
migrée vers `PrintPreviewModal` : l'overlay de l'aperçu, déjà visible à
ce moment-là (`z-index: 70`, au-dessus de `.sb-pdf-export-capture`,
`z-index: 60`), joue maintenant ce rôle sans bloc dédié supplémentaire.
`genererPdfBlob()` a été retiré avec lui (plus aucun appelant) ;
`capturerPages()` + `assemblerPdfDepuisPages()` couvrent maintenant tout
ce qu'il faisait. Chaque page a migré son `getElement`/ses classes de
capture à l'identique (toujours `.sb-pdf-export-capture` posée/retirée au
même moment), seul le point d'entrée change : un bouton ouvre l'aperçu
(`setPreviewOpen(true)`) plutôt que d'appeler `exporterPdf()`
directement.

**Articles offerts en carrés, plus en tableau, sur la confirmation de
commande.** La seconde `<table>` « CADEAUX OFFERTS » décrite plus haut
dans ce fichier est retirée de `.sb-receipt-print` ; une nouvelle section
« Articles offerts » (`receipt.cadeauxTitrePrint`, dont le texte devient
« Articles offerts » — plus « Cadeaux offerts ») prend sa place, toujours
sous les totaux : un carré par cadeau
(`.sb-receipt-print-cadeau`, 104px de côté, tous identiques, côte à côte
et passant à la ligne au besoin via `flex-wrap`), chacun avec la photo de
l'article recadrée sans déformation (`object-fit: cover`) ou un symbole
neutre (`ImageIcon`) si absente, la mention « Cadeau offert »
(`receipt.cadeauOffertBadge`, déjà utilisée ailleurs dans l'app) en
orange foncé du thème et en gras — lisible même en noir et blanc, le
poids de police portant la distinction là où la couleur disparaît — puis
le nom de l'article en petit, tronqué au milieu
(`tronquerMilieuNom(l.nom, 18)`). Jamais de montant. La section entière
ne s'affiche que si `lignesOffertes.length > 0` ; chaque carré porte
`.sb-pdf-no-split` (jamais coupé entre deux pages), mais pas la grille qui
les contient — avec de nombreux cadeaux, la section elle-même peut
déborder sur une page suivante, seul un carré pris individuellement ne
doit jamais l'être. L'ancien badge à emoji `CadeauBadge` et la modale
compacte d'aperçu à l'écran qui l'affichait (voir plus haut) sont retirés
avec elle, remplacés par l'aperçu commun ci-dessus ; les clés i18n
devenues sans emploi (`receipt.confirmee`, `receipt.cadeauxTitle`,
`receipt.offertPrint`) sont retirées en même temps.

**Tampon « Confirmée » placé intelligemment, jamais superposé ni coupé.**
Le tampon n'est plus niché dans `.sb-receipt-print` pour l'aperçu/le PDF
— il devient un élément frère, capturé séparément par la fonction
`composerTamponEtPiedDePage(pages, stampElement, footerElement,
pageHeightPx)` de `lib/pdfExport.js` (renommée depuis, voir « Corrections
visuelles » plus bas — elle compose aussi le pied de page désormais) : une
fois le document découpé en pages par `capturerPages()`, cette fonction
capture le tampon seul (`html2canvas` avec `backgroundColor: null`, même
largeur que le contenu principal) puis calcule l'espace déjà libre sous
le contenu de la dernière page (`pageHeightPx − lastPage.height`). S'il
tient dans cet espace, la dernière page s'agrandit pour l'inclure juste
en dessous du contenu existant, jamais par-dessus ; sinon, il part sur
une nouvelle page plutôt que de chevaucher quoi que ce soit ; dans le cas
limite (jamais atteint en pratique, le tampon tient largement dans une
page entière) où il ne tiendrait même pas sur une page complète, il est
réduit à l'échelle pour y tenir. Ce calcul se fait sur la hauteur réelle
déjà mesurée du contenu — il s'adapte donc automatiquement au nombre
d'articles, de cadeaux et de lignes d'acompte, sans aucune valeur
calibrée à la main. Aligné à droite (`text-align: right`, plutôt que le
centrage d'avant) dans l'espace libre, avec la même légère rotation
qu'avant. `.sb-receipt-print-stamp` (nichée, centrée) reste utilisée telle
quelle pour l'impression native (Ctrl+P, @media print, pagination du
navigateur) — masquée seulement pendant la capture html2canvas
(`.sb-receipt-print.sb-pdf-export-capture .sb-receipt-print-stamp`), qui
utilise exclusivement la version autonome ci-dessus. Le style visuel du
tampon lui-même (bordure, rotation, typographie) est désormais partagé
par les deux versions via une seule classe (`.sb-receipt-print-stamp-mark`,
posée sur le `<span>` intérieur dans les deux cas) plutôt que dupliqué.

**Vérification** : `npm run lint` (0 erreur), `npm run build`. Scénarios
couverts par capture Playwright : confirmation avec 0/1/4/12 cadeaux
(avec et sans photo), confirmation très courte et confirmation très
longue (plus de 2 pages d'articles), confirmation avec acompte versé —
dans chaque cas le tampon reste dans l'espace libre, jamais superposé à
un carré ou à une ligne de totaux, jamais coupé entre deux pages ;
aperçu ouvert pour chacun des autres documents listés plus haut ;
ordinateur et téléphone, mode clair et mode sombre (seule la carte de la
modale change, jamais le contenu des pages affichées) ; téléchargement
depuis l'aperçu avec un user-agent Safari iOS simulé et l'API Web Share
désactivée de force (même limite qu'ailleurs dans ce fichier : seul
Chromium est installé dans ce bac à sable, un comportement Safari/WebKit
authentique ou un appareil Android/iOS physique ne peuvent pas être
vérifiés directement ici).

**Correctif — fenêtre « Partager » de Windows au lieu d'un téléchargement
direct.** Régression introduite par ce changement lui-même : Chrome et
Edge sur Windows ont commencé à exposer `navigator.canShare({ files })`
à `true` même sur ordinateur, ce que `peutPartagerFichier()` prenait
jusque-là comme seul critère pour choisir l'API Web Share plutôt que le
téléchargement direct — un clic sur « Télécharger en PDF » ouvrait donc à
tort le sélecteur « Partager » natif de Windows. `navigator.canShare` ne
dit rien, à lui seul, sur le type d'appareil (téléphone/tablette vs
ordinateur). Corrigé en ajoutant `estTelephoneOuTablette()`
(`lib/pdfExport.js`) : `window.matchMedia('(pointer: coarse)').matches`
(pointeur **principal**, donc toujours faux sur un ordinateur même équipé
d'un écran tactile secondaire) **ou** un user-agent mobile explicite
(`android|iphone|ipad|ipod|mobi`) — le second signal seul en complément
du premier, pour couvrir un iPad récent dont l'UA par défaut imite celle
d'un Mac (`pointer: coarse` le détecte quand même). `peutPartagerFichier()`
exige désormais les deux conditions (appareil mobile **et** API
supportée) avant de choisir l'API Web Share ; un ordinateur retombe
systématiquement sur la fenêtre réservée (Safari bureau) ou le
téléchargement direct (`<a download>`, Chrome/Edge/Firefox), jamais sur
`navigator.share`. Un partage mobile annulé ou en échec (sélecteur fermé,
application cible indisponible...) retombe désormais silencieusement sur
le téléchargement direct plutôt que de ne rien faire ou de remonter une
erreur — la personne a cliqué sur « Télécharger en PDF », pas sur
« Partager », l'intention reste la même si le partage échoue. Toujours
un seul point d'entrée (`telechargerPagesEnPdf()`), partagé par tous les
documents via l'aperçu commun : aucun changement propre à une page.
Vérifié avec Playwright, un `<button>` de test appelant directement
`capturerPages()`/`telechargerPagesEnPdf()`, en simulant pour chaque
appareil le viewport, le user-agent et `isMobile`/`hasTouch`
(pilotant `pointer: coarse` côté Chromium) — `navigator.canShare` et
`navigator.share` remplacés par des espions pour observer laquelle des
trois voies (partage, fenêtre réservée, téléchargement direct) se
déclenche réellement :

| Appareil simulé | Méthode observée |
| --- | --- |
| Windows, Chrome | Téléchargement direct (`<a download>`) |
| Windows, Edge | Téléchargement direct (`<a download>`) |
| Mac, Safari | Fenêtre réservée, redirigée vers le `blob:` du PDF |
| Android, Chrome | `navigator.share` |
| iPhone, Safari | `navigator.share` |
| iPad, Safari (UA bureau, tactile) | `navigator.share` |

Dans chaque cas le fichier produit porte bien le nom déjà défini par le
document (ex. `INV-0001-fiche.pdf`). Même limite que partout ailleurs
dans ce fichier : seul Chromium est installé dans ce bac à sable — ces
résultats viennent de la simulation de viewport/UA/tactile de Chromium,
pas d'un vrai moteur Safari/WebKit ni d'un appareil physique.

## Corrections visuelles : tampon sur fond noir, cases de cadeaux, filtre statut/catégories

Trois défauts constatés sur des captures réelles (confirmation de
commande en PDF ouvert sur iPhone, liste des articles), corrigés
ensemble.

**1. Tampon « Confirmée » sur un bandeau noir — cause exacte trouvée dans
`lib/pdfExport.js`, pas un problème de thème.** `composerTamponIntelligent`
(voir « Aperçu avant impression... » plus haut) composait le tampon sur un
`canvas` fraîchement créé — transparent par défaut partout où rien n'est
dessiné — par-dessus un `stampCanvas` lui-même capturé avec
`backgroundColor: null` (transparent hors du tracé réel du tampon, pour
se fondre avec n'importe quel fond). Cette transparence ne posait aucun
problème à l'écran (l'aperçu insère directement le `<canvas>` dans
`.sb-print-preview-page`, qui a son propre fond blanc opaque en CSS — la
zone transparente s'y fond naturellement) mais `assemblerPdfDepuisPages`
encode chaque page en **JPEG** (`canvas.toDataURL("image/jpeg", ...)`) —
un format sans canal alpha : un navigateur qui aplatit un canvas
semi-transparent vers ce format le fait sur un fond **noir**, jamais
blanc. D'où le bandeau noir, uniquement visible dans le PDF
téléchargé/ouvert sur téléphone, jamais dans l'aperçu — aucune variable
CSS de thème en cause (vérifié : aucun `var(--...)` n'existe nulle part
dans tout le bloc `.sb-receipt-print*` de `globals.css`, toutes les
couleurs y sont déjà en dur, volontairement indépendantes du thème).
**Corrigé** en remplissant explicitement un fond blanc opaque
(`ctx.fillStyle = "#fff"; ctx.fillRect(...)`) sur chaque `canvas`
nouvellement créé par la fonction, avant tout `drawImage` — reste
désormais blanc (couleur du papier) quelle que soit la zone, y compris
une fois encodé en JPEG.

**Repositionné au passage** : le tampon apparaissait auparavant après
TOUT le contenu capturé, pied de page « Propulsé par Doka » inclus
(celui-ci faisait partie du même `canvas` principal, jamais exclu). La
fonction, renommée `composerTamponEtPiedDePage`, capture désormais aussi
le pied de page séparément (`footerRef`/`getFooterElement`, même
principe que le tampon — masqué par
`.sb-receipt-print.sb-pdf-export-capture .sb-receipt-print-footer` pendant
la capture du contenu principal, visible uniquement le temps de sa propre
capture autonome via `.sb-receipt-print-footer-standalone`) et compose
les deux, dans cet ordre, dans l'espace libre de la dernière page : le
tampon d'abord, juste sous les totaux/cadeaux, puis le pied de page
juste en dessous — qui reste ainsi toujours le tout dernier élément du
document. L'impression native (Ctrl+P) n'a pas eu besoin de ce
changement : ses propres versions nichées (`.sb-receipt-print-stamp`,
`.sb-receipt-print-footer`) étaient déjà dans le bon ordre dans le DOM.

**2. Cases « Articles offerts » trop grandes, fond gris incohérent.**
`.sb-receipt-print-cadeau-photo` passe de 104px à 40px (×1,18 par rapport
à la case photo du tableau, `.sb-receipt-print-table-photo img`, 34px —
sous le maximum ×1,25 demandé), même rayon de bordure (6px) et même
recadrage (`object-fit: cover`) que cette référence. **Fond passé de
`#f8f7f5` (gris) à `#fff` (blanc)** sur toutes les cases, photo ou
non : c'est précisément ce fond gris, visible par transparence derrière
une photo au format PNG avec canal alpha, qui faisait paraître une case
différente des autres (ex. « Pince à cheveux ») alors que la règle CSS
était déjà strictement identique pour toutes les cases — un fond blanc se
fond avec le papier du document dans ce même cas, invisible quelle que
soit la photo. Mention « Cadeau offert » et nom réduits en proportion
(10px/10,5px → 8,5px/9px), `LONGUEUR_NOM_CADEAU` recalibrée (18 → 12
caractères) pour cette largeur plus étroite, espacement de la grille
resserré (14px → 10px). Vérifié avec un harnais Playwright isolé (trois
cases : photo normale, photo avec fond transparent, sans photo) : les
trois montrent désormais exactement le même fond blanc, la même taille et
la même bordure.

**3. Filtre Actifs/Désactivés/Tous mélangé aux pastilles de catégorie,
dans `app/(app)/articles/page.js`.** Un statut n'est pas une catégorie :
les deux vivaient pourtant sur la même rangée de pastilles
(`.sb-toggle-group`), ce qui pouvait laisser croire que « Désactivés »
était une catégorie parmi d'autres. **Isolé dans un menu déroulant dédié**
(`.sb-filtre-statut`, à droite de la recherche sur la ligne 1) — chaque
`<option>` porte déjà le préfixe « Statut : » (`articles.filtreStatutOption`,
`(v) => "Statut : " + v.label`), donc le menu fermé affiche toujours la
valeur choisie avec ce préfixe, sans élément de mise en page séparé pour
lui. **Mis en évidence** (`.sb-filtre-statut-applique` : bordure et texte
à la couleur du thème, `var(--accent)`/`var(--accent-text)`) dès qu'une
valeur autre que « Actifs » (la valeur par défaut) est choisie. La ligne 2
ne contient plus que les catégories, inchangées, sur une rangée qui
défile désormais horizontalement (`.sb-toggle-group-scroll` : `flex-wrap:
nowrap`, `overflow-x: auto`) plutôt que de passer à la ligne, utile
surtout sur téléphone si elles sont nombreuses. Les deux filtres restent
combinés par la même fonction `appliquerFiltresArticles()` qu'avant
(compteur, pagination, export Excel, PDF, agrégat de marge) — seule
l'interface change, aucune logique de filtrage retouchée. Sur téléphone
(testé à 390px de large), la recherche prend toute la largeur et le menu
de statut passe en dessous d'elle (`flex-wrap: wrap` sur leur conteneur
commun) ; rien ne déborde de l'écran à aucune des largeurs testées.

**Vérifié avec un harnais Playwright isolé** (CSS réel du projet servi en
local, sans dépendre de Supabase) plutôt qu'avec l'app elle-même — ce bac
à sable n'a pas de connexion Supabase réelle pour afficher la confirmation
d'une vraie commande ou la vraie liste d'articles (limite déjà documentée
ailleurs dans ce fichier) : pour le point 1, un test de pixel (lecture de
`getImageData` après encodage JPEG, à l'endroit exact où un fond
transparent subsistait auparavant) confirme `rgb(255, 255, 255)` avec le
correctif, contre `rgb(0, 0, 0)` sans lui (vérifié en rejouant
volontairement la version non corrigée) — preuve directe, pas seulement
visuelle, que le bandeau noir ne peut plus apparaître. Pour les points 2
et 3, captures d'écran en mode clair/sombre et aux largeurs
ordinateur/téléphone (1000px et 390px).

## Articles offerts (cadeaux)

Dans **Nouvelle commande**, une section « 🎁 Cadeaux offerts (facultatif) »
distincte de la liste des articles vendus (`app/(app)/nouvelle/page.js`) —
même sélecteur `ArticleSelect` + quantité, mais jamais d'article ajouté
par défaut : tant que cette section reste vide, rien ne change nulle
part dans l'app par rapport à avant cette fonctionnalité.

**Une seule idée technique porte tout le reste** : une ligne offerte est
une ligne de `commande_lignes` presque comme une autre (`offert = true`,
`supabase-articles-offerts-migration.sql`), sauf que son `prix_vente` est
toujours forcé à `0` — jamais le prix catalogue de l'article — quel que
soit le prix de vente normal de l'article. Comme le CA d'une commande est
déjà `somme(prix_vente × quantite)` et sa marge réelle déjà `somme((prix_vente
− prix_achat − frais_annexes) × quantite)` (voir « Commandes : cycle de vie »
plus haut), ces deux formules existantes — inchangées, jamais un cas
particulier ajouté pour `offert` — donnent automatiquement le bon résultat :
un cadeau n'ajoute jamais rien au CA, et son coût réel
(`prix_achat + frais_annexes`, toujours renseigné normalement) réduit bien
la marge. Ce même principe s'applique aux trois endroits qui recalculent
CA/marge : la création (`nouvelle/page.js`), la modification d'une commande
en attente (`commandes/[id]/page.js`) et l'aperçu en direct des deux pages.

**Stock partagé entre vendus et offerts** : les deux sections puisent dans
le même stock réel de l'article — `stockDispo(id)` soustrait la quantité
déjà utilisée dans les deux listes à la fois, pas seulement celle des
articles vendus, pour qu'un article ne puisse jamais être à la fois
« encore disponible à la vente » et « encore disponible en cadeau »
au-delà de ce qu'il reste physiquement. Une ligne offerte déduit le stock
réel exactement comme une ligne vendue, au moment où la commande passe
« Livrée » (`marquerLivree()`, aucune distinction `offert` dans cette
boucle) — et compte donc aussi dans le **stock théorique** (voir section
suivante) tant que la commande reste en attente : `enAttenteParArticle`
somme déjà toutes les `commande_lignes` d'une commande en attente sans
filtrer sur `offert`, un cadeau en attente de livraison réserve donc bien
du stock comme un article vendu, sans aucun changement de code nécessaire
à cet endroit.

**Sur la confirmation** (écran, PDF, `components/Receipt.js`) : si la
commande contient au moins une ligne offerte, une section « 🎁 CADEAUX
OFFERTS » distincte apparaît sous la liste des articles vendus, chaque
ligne portant une étiquette « 🎁 Cadeau offert » à la place d'un prix —
sans cette ligne offerte, la section entière n'est jamais rendue, la
confirmation reste identique à avant. Couleurs de cette étiquette
(`CadeauBadge`) recopiées en dur depuis `--amber`/`--amber-bg` du thème
clair, jamais `var(--amber)` directement : `Receipt.js` force déjà un
fond blanc fixe partout (écran comme impression), indépendant du mode
sombre — utiliser la variable CSS ferait apparaître la teinte assombrie
pensée pour un fond sombre sur ce fond blanc, illisible (même raison que
l'accent `#E07A29` déjà en dur dans ce fichier). Le message WhatsApp
pré-rempli (texte, pas le PDF joint) porte la même section séparée en
clair. La page de détail d'une commande (`commandes/[id]/page.js`)
affiche la même étiquette (`sb-badge sb-badge-amber`, cette fois via les
variables CSS habituelles — cette page-là suit bien le thème de l'app)
à côté de chaque ligne offerte dans son propre tableau.

**Modifier une commande en attente qui contient déjà un cadeau** : la
modale d'édition ne permet pas d'en ajouter un nouveau (pas de section
dédiée là-bas), mais préserve celui déjà présent — `ouvrirEdition()`
recopie `offert` depuis chaque ligne existante, et `addEditLigne()` ne
fusionne jamais une quantité ajoutée via le simple champ d'ajout dans une
ligne déjà offerte (seulement dans une ligne vendue), pour ne jamais
transformer silencieusement une partie d'un cadeau en vente. Limite
connue, jamais rencontrée en pratique : un même article à la fois vendu
ET offert dans une même commande n'est pas entièrement démêlable dans
cette modale (elle n'a jamais distingué plus d'une ligne par article,
même avant cette fonctionnalité) — seule la création (`nouvelle/page.js`,
deux listes séparées) gère ce cas sans ambiguïté.

**Jamais confondus avec une vente dans les rapports** : `offert = false`
ajouté aux requêtes qui comptent des ventes par article —
`app/(app)/statistiques/page.js` (produits les plus vendus) et
`app/(app)/clients/[id]/page.js` (dernier achat/produit favori d'un
client, un cadeau n'étant pas un achat). Jamais ajouté en revanche aux
requêtes de stock réservé (`app/(app)/articles/page.js`,
`app/(app)/articles/[id]/page.js`) ni à Trésorerie, qui n'a de toute façon
jamais besoin d'y toucher : elle ne lit que `commandes.ca`/`commandes.marge`,
déjà corrects par construction. L'export Excel des commandes
(`app/(app)/commandes/page.js`) ajoute `(offert)` en clair après chaque
article concerné dans la colonne récapitulative, pour rester sans
ambiguïté une fois hors de l'app.

## Stock théorique

Le stock affiché sur la page Articles (`articles.stock`) est le stock réel.
À côté, la colonne **Stock théorique** = stock réel − somme des quantités de
cet article dans les commandes encore `en_attente`. Le badge « Totalement
commandé » n'apparaît que si ce stock théorique est ≤ 0 **et** qu'il existe
au moins une commande en attente sur cet article (`enAttenteParArticle`) —
un article neuf à stock réel 0 sans aucune commande passée n'a théorique
que 0 lui aussi (0 − 0), mais ce n'est pas la même situation : le badge
« Rupture » de la colonne suivante suffit à la signaler, sans laisser
penser à tort que des clients attendent une livraison.

Le stock ne doit jamais être négatif : le champ « Stock initial » du
formulaire de création a `min={0}` (le clic sur la flèche de décrément d'un
`<input type="number">` vide sans `min` fait descendre à -1, pas à 0 —
c'était la cause d'un article créé à stock 0 s'affichant en -1) et
l'enregistrement clampe la valeur via `Math.max(0, ...)`, comme le fait
déjà l'édition d'un article existant.

Dans **Nouvelle commande**, sélectionner un article dont le stock théorique
est ≤ 0 affiche un avertissement à cet endroit précis — mais le stock
théorique peut tomber à 0 pour deux raisons bien différentes, distinguées
via `enAttenteParArticle[id]` : des commandes en attente qui couvrent tout
le stock réel (« Cet article est déjà totalement commandé... »), ou un
article qui n'a tout simplement aucun stock réel sans jamais avoir été
commandé — ex. un article tout juste créé à 0 (« Cet article n'a
actuellement aucun stock disponible. »). L'article reste sélectionnable
dans le champ dédié tant que le stock réel le permet ; le sélecteur
lui-même (`components/ArticleSelect.js`) désactive les articles à stock
réel ≤ 0, indépendamment de ce message.

**Sélecteur d'article avec recherche + miniature** :
`components/ArticleSelect.js` remplace le `<select>` natif — un `<option>`
HTML ne peut ni filtrer en tapant, ni contenir d'image (limitations
universelles des navigateurs), donc un champ de recherche avec
suggestions (fermeture au clic extérieur) filtre la liste en temps réel
sur `articles.nom` **et `articles.code`** (recherche insensible à la
casse, sur toute la chaîne, pas seulement le début) et affiche la photo
de chaque résultat en miniature à côté de son code/nom/prix/stock
(`getLabel`, propre à chaque écran appelant), avec le même pictogramme de
repli que `ImageUploadField` pour les articles sans photo. Le champ reste
utilisable au clavier (Entrée sélectionne le premier résultat non
désactivé, Échap referme et revient au nom déjà sélectionné) comme au
clic/tactile (choisir une suggestion). Utilisé à la fois dans Nouvelle
commande et dans la modale d'édition d'une commande (Commandes) — même
composant, même comportement de recherche aux deux endroits.

**Sélecteur de client avec recherche** : `components/ClientSelect.js`
remplace, sur le même principe, le `<select>` natif utilisé pour choisir
un **client déjà enregistré** (Nouvelle commande, et la modale de
modification d'une commande) — même panneau de suggestions, mêmes classes
CSS partagées (`app/globals.css`, `.sb-search-select-*`, renommées depuis
`.sb-article-select-*` pour refléter ce partage), recherche filtrant sur
`clients.nom` **et `clients.telephone`** (comparaison du téléphone sur les
chiffres seuls, préfixes/espaces ignorés). Deux différences propres au
choix d'un client, plutôt qu'un article :
- une fois un résultat choisi, le champ de recherche est remplacé par une
  carte compacte (initiales + nom + téléphone, les clients n'ayant pas de
  photo) avec un bouton « Changer » qui rouvre la recherche — plutôt que
  de rester éditable comme pour un article ;
- les clients désactivés (`clients.actif = false`) ne sont jamais proposés
  dans les suggestions ; un client déjà choisi puis désactivé depuis (la
  modale de modification d'une commande peut se retrouver dans ce cas)
  continue cependant de s'afficher correctement dans la carte "sélectionné"
  — seul un **nouveau** choix vers un autre client désactivé est exclu.

Le message « Aucun client trouvé » propose, dans Nouvelle commande, un
accès direct au formulaire « Nouveau client » (même parcours de création
qu'avant, inchangé) ; la modale de modification d'une commande, elle, ne
permet déjà de choisir que parmi des clients existants, donc pas de ce
raccourci à cet endroit.

## Code article

Chaque article reçoit à sa création un code unique et définitif au
format `ART-0001`, `ART-0002`... — numérotation propre à chaque boutique
(chaque boutique repart de `ART-0001`), jamais réattribué même après
suppression d'un article. Sur le même principe que `commandes.numero`
(`CMD-0001`), mais **pas la même implémentation** : la numérotation des
commandes reste calculée côté client (`business.next_numero` lu puis
incrémenté par deux appels séparés, voir `app/(app)/nouvelle/page.js`),
sans aucune garantie d'atomicité si deux commandes sont créées
quasi simultanément depuis deux appareils ; le code article, lui, est
entièrement attribué côté base de données, de façon atomique.

**`supabase-articles-code-migration.sql`** :

- `articles.code` (`text not null`, contrainte d'unicité sur
  `(business_id, code)`) et `businesses.next_code_article` (compteur par
  boutique, défaut `1`).
- **`gerer_code_article()`** (`security definer`, deux triggers
  `before insert`/`before update` sur `articles`) :
  - À l'**insertion**, ignore toute valeur de `code` envoyée par le
    client (même via un appel direct à l'API REST en dehors de cette
    app) et attribue toujours `'ART-' || lpad(next_code_article, 4, '0')`,
    en incrémentant le compteur de la boutique dans la même opération
    (`update businesses set next_code_article = next_code_article + 1
    where id = ... returning next_code_article - 1`) — cet `update`
    verrouille la ligne `businesses` concernée jusqu'à la fin de la
    transaction, donc deux créations quasi simultanées pour la même
    boutique sérialisent naturellement sur ce verrou et reçoivent
    toujours deux numéros distincts.
  - À la **modification**, reverrouille systématiquement `code` sur sa
    valeur d'origine (`new.code := old.code`) quoi que le client
    envoie — jamais modifiable après coup, par l'UI comme par un appel
    direct à l'API.
  - À la **suppression**, rien de spécial : `next_code_article` n'est
    jamais décrémenté, donc un code supprimé n'est jamais réattribué.
  - `security definer` est ici indispensable, pas seulement une
    précaution : `next_code_article` n'apparaît volontairement dans
    aucun `grant update` accordé à `authenticated` (voir « Durcissement
    RLS » plus bas, même principe que `rapport_hebdo_dernier_envoi` ou
    tout autre compteur/état interne de `businesses`) — sans
    `security definer`, le trigger s'exécuterait avec les privilèges de
    l'appelant et échouerait à chaque insertion faute de droit d'écrire
    cette colonne.
- **Backfill rejouable sans risque** : une requête `with ... row_number()
  over (partition by business_id order by created_at asc, id asc)`
  attribue un code à tous les articles déjà existants au moment de la
  migration (le plus ancien reçoit `ART-0001`), en reprenant après le
  plus grand code déjà attribué à chaque boutique plutôt que de
  toujours repartir de 1 — seules les lignes `where code is null` sont
  concernées, donc une exécution ultérieure ne trouve plus rien à faire.
  Exécuté **avant** la création des triggers ci-dessus : le trigger de
  verrouillage sur `update`, s'il existait déjà à ce moment, annulerait
  silencieusement cette toute première attribution. `next_code_article`
  de chaque boutique est ensuite recalculé depuis `max(code) + 1` —
  sûr à rejouer à tout moment, y compris après que de nouveaux articles
  ont déjà été créés par le trigger, puisque cette étape ne fait que
  reconfirmer l'invariant déjà en place plutôt que de le perturber.

**Affichage** : colonne dédiée (première colonne, police mono) sur la
liste du stock (`/articles`) et dans l'export Excel/PDF (voir « Export
Excel » plus haut), champ sur la fiche détaillée
(`app/(app)/articles/[id]/page.js`), préfixe du libellé dans
`ArticleSelect.js` (Nouvelle commande et modification d'une commande).
**Jamais affiché sur le catalogue partageable**
(`app/(app)/catalogue/page.js`) ni sur la confirmation de commande
imprimée/PDF (`components/Receipt.js`) — un code interne de gestion de
stock n'a pas sa place sur un document destiné à un client.

## Coût moyen pondéré (CMUP) à chaque réapprovisionnement

Depuis `supabase-reappro-cout-moyen-migration.sql`, `articles.prix_achat`
et `articles.frais_annexes` ne sont plus directement écrasés par un
réapprovisionnement : ils deviennent la **moyenne pondérée** entre le
stock réel actuel (à son coût actuel) et la quantité reçue (au coût de ce
nouveau lot), calculée séparément pour chacun des deux champs —
`(stock_actuel × coût_actuel + quantité_reçue × coût_du_lot) ÷
(stock_actuel + quantité_reçue)`, arrondie à 2 décimales. Si le stock réel
actuel est nul ou négatif, le nouveau coût s'applique directement (rien à
pondérer). Exemple vérifié : 5 unités en stock à 18 250 F + 10 unités
reçues à 20 280 F → coût moyen ≈ 19 603 F (exactement 19 603,33, arrondi
affiché à l'entier FCFA le plus proche comme partout ailleurs dans
l'app), valeur de stock (15 × 19 603,33) = 294 050 F.

**Calcul entièrement côté base de données, jamais confié au client** :
`appliquer_cout_moyen_pondere()` (`security definer`, trigger
`before insert` sur `reappros`) verrouille d'abord la ligne `articles`
concernée (`select ... for update`), ce qui sérialise deux
réapprovisionnements quasi simultanés du même article — le second
attend la fin de la transaction du premier avant de lire, et part donc
du stock/coût déjà mis à jour, jamais d'une valeur périmée qui
produirait une moyenne incohérente. L'app elle-même n'envoie plus
qu'un `insert` dans `reappros` (quantité, coût du lot) —
`articles.stock/prix_achat/frais_annexes` ne sont plus jamais mis à
jour directement depuis le client (voir `validerReappro()`,
`app/(app)/articles/[id]/page.js`). Aucun droit d'écriture
supplémentaire n'est ouvert pour autant : `articles.prix_achat`/
`frais_annexes` n'a jamais été restreint par colonne (contrairement à
`businesses`, voir « Durcissement RLS » plus bas) — `security definer`
garantit seulement que le calcul reste fiable quel que soit l'appelant,
même principe que `gerer_code_article()` (« Code article » ci-dessus).

**Arrondi cohérent d'un réapprovisionnement à l'autre** : `round(..., 2)`
systématique, jamais une précision qui varierait d'un calcul à l'autre —
une dérive d'arrondi cumulée au fil de réappros successifs produirait des
écarts croissants entre le coût affiché et la vraie valeur du stock.

**Historique enrichi** (`reappros.prix_achat_moyen`/`frais_annexes_moyen`,
nouvelles colonnes, nullables) : chaque entrée conserve désormais, en plus
de la quantité reçue et du coût du lot (`prix_achat`/`frais_annexes`,
sens inchangé), le coût moyen obtenu après calcul pour cette entrée
précise — renseigné uniquement par le trigger, jamais rétroactivement
pour les réappros déjà existants avant cette migration (`NULL`, affiché
« — » dans l'historique). Visible sur la fiche article
(`app/(app)/articles/[id]/page.js`) et l'historique global du stock
(`app/(app)/articles/page.js`).

**Ce qui ne change pas :**

- **Commandes déjà livrées, ou simplement déjà créées** : `ca`/`marge`
  (`commandes`) et `prix_achat`/`frais_annexes` (`commande_lignes`) sont
  déjà capturés au moment où la commande est **passée**
  (`app/(app)/nouvelle/page.js`, `valider()`), jamais recalculés depuis
  `articles`. **Vérifié explicitement pour cette migration** : marquer
  une commande « Livrée » (`marquerLivree()`,
  `app/(app)/commandes/[id]/page.js`) ne touche qu'au stock
  (`articles.stock -= quantité`) — jamais à `commande.ca`/`marge` ni à
  `commande_lignes.prix_achat`/`frais_annexes`, qu'un ou plusieurs
  réapprovisionnements aient entre-temps changé le coût moyen de
  l'article ou non. **Le coût retenu pour une commande est donc toujours
  celui en vigueur au moment où elle a été passée, jamais celui du jour
  de sa livraison** — comportement déjà en place avant cette migration,
  confirmé ici et volontairement inchangé.
- **Articles déjà existants** : aucun backfill, aucun recalcul
  rétroactif — leur `prix_achat`/`frais_annexes` actuel devient
  simplement le point de départ du premier réapprovisionnement suivant.
- **Modification manuelle (« Modifier l'article »)** : `validerEdition()`
  continue d'écrire `prix_achat`/`frais_annexes` directement, sans
  passer par `reappros` ni par le trigger — reste la seule façon
  d'écraser directement le coût moyen (ex. correction d'une erreur de
  saisie), inchangée par cette migration.

## Achats et approvisionnement (réceptions de marchandise)

Module facultatif, activable **boutique par boutique** par l'Administration
(`supabase-achats-approvisionnement-migration.sql`), qui remplace
l'ancien réapprovisionnement direct (`reappros`, ci-dessus) par des
**réceptions de marchandise** structurées, avec leur propre numérotation,
leurs propres frais annexes (répartis ou non) et leur propre historique —
sans dupliquer la logique du coût moyen pondéré, réutilisée telle quelle.

**Activation** : `businesses.module_achats_actif` (booléen, `false` par
défaut, jamais accordée en écriture à `authenticated` — même principe que
`subscription_status`/`is_admin`, voir « Fonctionnement du compte /
abonnement » plus haut).
Seule `admin_set_module_achats_actif()` (`security definer`, vérifie
`is_admin_user()`) peut la modifier, depuis l'interrupteur « Module
Achats » de la fiche commerçant (`app/(app)/admin/commercants/[id]/page.js`).
Les comptes admin l'ont automatiquement dès la migration. **Module
inactif : rien ne change** — `articles`/`app/(app)/articles/page.js` et
le réapprovisionnement par `reappros` fonctionnent exactement comme
avant, et le menu « Stock » (renommé depuis « Stock / Articles », l'écran
reste identique) ouvre directement la liste d'articles.

**Module actif**, le menu « Stock » ouvre d'abord une page d'accueil à
deux cartes (`app/(app)/stock/page.js`) : « Article » (la liste
habituelle, `/articles`) et « Achats et approvisionnement » (l'historique
des réceptions, `/achats`). Sur la carte Article : la création directe
d'un nouvel article disparaît (uniquement possible via une réception
désormais), et `prix_achat`/`frais_annexes` deviennent en lecture seule
dans « Modifier l'article » — **appliqué aussi côté base de données** par
`trg_verrouiller_cout_achat` (`before update` sur `articles`), qui ne
bloque que les écritures faites directement sous le rôle `authenticated`
(`current_user = 'authenticated'`) quand `module_achats_actif` est vrai
pour la boutique de l'article : le trigger de coût moyen
(`appliquer_cout_moyen_pondere()`, toujours `security definer`) et les
deux fonctions de réception ci-dessous écrivent, elles, sous les
privilèges du propriétaire de la fonction (jamais `authenticated`), donc
jamais bloquées — un `grant`/`revoke` de colonne classique ne suffisait
pas ici puisque la restriction dépend de `module_achats_actif`, propre à
chaque boutique, pas d'un privilège global sur la table. Le bouton
« Réapprovisionner » d'une fiche article ouvre alors une nouvelle
réception pré-remplie avec cet article (`/achats/nouvelle?article=<id>`)
plutôt que l'ancienne fenêtre de réappro direct.

**Tables** (`receptions`/`reception_lignes`, RLS identique aux autres
tables métier — accès limité à sa boutique). Une réception est d'abord un
**brouillon** (`statut = 'brouillon'`) : son numéro (`REC-0001`, séquence
par boutique, `businesses.next_numero_reception`) est attribué tout de
suite par `gerer_numero_reception()`, même principe que `gerer_code_article()`
(« Code article » ci-dessus), mais **le stock n'est pas touché** avant
validation. Un brouillon reste modifiable/supprimable à volonté
(`app/(app)/achats/[id]/page.js` sert à la fois d'éditeur de brouillon et
de consultation une fois validé/annulé) : fournisseur (texte libre,
facultatif), date, lignes ajoutées/retirées une à une (article existant
via `ArticleSelect`, ou création d'un nouvel article inline — nom,
catégorie, unité, photo, prix de vente — dont le code `ART-xxxx` n'est
attribué qu'à la validation, par le trigger existant). Une réception
validée ou annulée n'est plus modifiable : verrouillé par
`trg_verrouiller_reception_update`/`_delete`/`_ligne`, même mécanisme de
distinction par `current_user` que `trg_verrouiller_cout_achat` ci-dessus.

**Frais annexes, groupés ou non** : un seul article, la case « Frais
groupés » reste grisée (toutes les lignes d'un brouillon à une seule
ligne forcent `frais_groupes = false`) et le champ frais annexes
s'applique directement à cette ligne. Deux lignes ou plus, la case devient
cochable ; cochée, un seul montant (`receptions.frais_total`) est réparti
au prorata de la valeur d'achat (`quantité × coût unitaire`) de chaque
ligne au moment de la validation — la **dernière ligne reçoit le reste
exact** plutôt qu'une part arrondie séparément, pour que la somme des
parts égale toujours le total saisi au centime. Si le nombre de lignes
redescend à une seule (suppression), les frais groupés sont automatiquement
reportés sur cette ligne restante et la case se regrise
(`ajusterFraisGroupesSiUnSeul()`, côté client — le vrai calcul, lui, n'est
de toute façon refait qu'à la validation).

**Validation** (`valider_reception(p_reception_id)`, `security definer`,
vérifie `owner_id = auth.uid()` sur la boutique de la réception comme
`verifier_expiration_abonnement()`) : une seule transaction qui, pour
chaque ligne, dans l'ordre de création — crée le nouvel article s'il n'existe
pas encore (`insert into articles`, code `ART-xxxx` attribué par le
trigger déjà en place), verrouille la ligne `articles` concernée
(`select ... for update`, même principe que `appliquer_cout_moyen_pondere()`),
calcule la part de frais répartie, en déduit le coût de revient unitaire
(coût unitaire + frais réparti ÷ quantité), **recalcule le coût moyen
pondéré en réutilisant exactement la même formule** — extraite dans
`calculer_cout_moyen_pondere()`, appelée aussi bien par
`appliquer_cout_moyen_pondere()` (réappro direct, module inactif) que par
`valider_reception()` (aucune duplication de cette logique) —, augmente
le stock réel de la quantité reçue, puis enregistre sur la ligne
elle-même le stock et le coût moyen avant/après (`stock_avant`/`_apres`,
`prix_achat_moyen_avant`/`_apres`, `frais_annexes_moyen_avant`/`_apres`),
pour l'historique et une éventuelle annulation. Contrôles faits avant
toute écriture (en cas d'échec, rien n'est créé ni modifié) : au moins
une ligne, quantités/coûts/frais non négatifs, noms de nouveaux articles
non vides et non dupliqués (entre eux comme avec le stock existant).
**Double clic** : le bouton se désactive dès le premier clic côté client,
et côté base `select ... for update` sur la réception sérialise tout
appel concurrent — le second voit déjà `statut <> 'brouillon'` une fois
le premier terminé, et échoue proprement (« Cette réception a déjà été
validée ou annulée. ») plutôt que de revalider.

**Annulation** (`annuler_reception(p_reception_id)`, réception validée
uniquement) : possible seulement si la réception est, pour **chacun** de
ses articles, la plus récente réception validée (sinon : « corrigez par
une nouvelle réception »), et si le stock actuel couvre encore la
quantité reçue par cette réception (sinon, même message). Si ces deux
conditions tiennent, le stock et le coût moyen de chaque article sont
restaurés aux valeurs `_avant` enregistrées à la validation, et la
réception passe à `'annulee'`. Les articles créés par cette réception
restent présents, à 0 de stock — jamais supprimés.

**Historique** (`/achats/receptions` — la carte « Achats et
approvisionnement » elle-même, `/achats`, affiche désormais trois volets :
Commandes fournisseurs, Réceptions, Fournisseurs, voir la section
suivante — pagination à 10 comme les autres listes) : numéro, date,
fournisseur, nombre de lignes, total, statut. Le détail d'une réception
(`/achats/<id>`) propose un export PDF A4 (`lib/pdfExport.js`, mêmes
garanties qu'ailleurs : aucun élément coupé entre deux pages, noms
d'articles tronqués au milieu) une fois la réception validée ou annulée,
et indique la commande fournisseur d'origine quand elle vient de là (voir
plus bas).

**Ce qui ne change pas** : une réception ne touche jamais qu'au stock
**réel** — les réservations d'acomptes et le calcul du stock théorique
gardent leurs propres règles (« Stock théorique » ci-dessous), et les
marges déjà capturées sur des commandes existantes ne sont jamais
recalculées (même garantie que pour le CMUP ci-dessus). Aucune régression
sur l'impression/trésorerie/catalogue, qui ne lisent que `articles` et
n'ont aucune notion du module Achats.

### Fournisseurs et commandes fournisseurs

Deux volets en plus de la carte « Achats et approvisionnement »
(`supabase-commandes-fournisseurs-migration.sql`, après la migration
Achats ci-dessus et après `supabase-caisse-migration.sql` dont elle
réutilise `enregistrer_sortie_achat()`) — toujours soumis à
`module_achats_actif`, jamais vérifié séparément côté base (même
principe que `valider_reception()`).

**Fournisseurs** (`/achats/fournisseurs`) : fiche simple (nom, téléphone,
pays, notes), recherche, désactivation plutôt que suppression (même
principe que les clients/articles), avec l'historique de ses commandes et
de ses paiements sur sa fiche.

**Commandes fournisseurs** (`/achats/commandes`, numérotées `CF-0001` par
boutique, même mécanisme que `REC-xxxx`/`RET-xxxx`) : statuts brouillon →
commandée → partiellement reçue/reçue, ou annulée à tout moment avant
réception complète. **Brouillon, commandée et partiellement reçue restent
modifiables** (ajuster une ligne en attendant la livraison) ; seule une
commande reçue ou annulée est verrouillée — ces transitions précises sont
posées par un trigger, jamais par une simple absence de policy. Une
commande n'a par elle-même aucun effet sur le stock, les coûts ni la
caisse : tout se joue à la réception.

Chaque ligne est un article existant ou un nouvel article simplement
décrit (nom, catégorie, unité, photo) — il n'est créé qu'à la réception
qui le reçoit (`valider_reception()` étendue, voir plus bas), jamais à la
création de la ligne.

**Détection de doublons par mots-clés** (`lib/articleMatch.js` +
`components/ArticleDuplicateSuggestions.js`, composant unique partagé
entre la ligne de commande fournisseur et la création d'un nouvel article
en réception) : dès 2 caractères saisis, suggère les articles existants
dont le nom contient tous les mots tapés, accents/tirets/casse/ordre des
mots ignorés (« gogo curl » trouve « Freetress Gogo curl crochet 2 »).
Chaque suggestion montre photo, nom tronqué, code et stock ; un article
désactivé apparaît avec son badge, non sélectionnable. Un clic transforme
la ligne en « article existant », quantité et coût déjà saisis conservés.
Les noms de nouveaux articles déjà utilisés sur une autre ligne du même
document sont aussi signalés. **Le vrai refus reste côté base** : un nom
identique après normalisation (`normaliser_nom_article()`, même principe
que les suggestions mais en SQL) à un article déjà existant est refusé à
la création — la suggestion n'est qu'un confort, jamais la seule
protection.

**Paiements** (`commande_fournisseur_paiements`, jamais modifiable ni
supprimable — une erreur se corrige par un remboursement, qui crée sa
propre écriture) : chaque paiement appelle `enregistrer_sortie_achat()`
de la Caisse dans la même transaction — prélevé d'office sur le fonds de
roulement, avec une proposition de compléter par la marge disponible si
le fonds ne suffit pas (« Fonds de roulement insuffisant : il manque X F.
Prélever X F sur la marge ? »), refusé si rien ne suffit. Plafonné au
reste dû (total des lignes + frais annexes prévus, moins déjà payé). Une
commande annulée garde ses paiements déjà effectués visibles.

**Réception depuis une commande** (bouton « Réceptionner ») : ouvre une
réception pré-remplie avec les lignes encore à recevoir (quantité
commandée moins déjà reçue), nouveaux articles décrits compris —
`app/(app)/achats/nouvelle/page.js` étendu, `?commande=<id>` en plus de
l'existant `?article=<id>`. À la validation, `valider_reception()` (déjà
étendue plus haut pour le nom normalisé) reporte en plus la quantité
reçue sur la ligne de commande concernée et recalcule le statut de la
commande (reçue si tout est reçu, partiellement reçue sinon) — jamais si
la commande est déjà annulée. `annuler_reception()` fait le mouvement
inverse : remet la quantité reçue et le statut de la commande. Plusieurs
réceptions successives sur une même commande sont possibles ; une
réception sans commande reste possible, inchangée.

## Inventaire (comptage physique, écarts valorisés)

Troisième carte de l'écran Stock (`supabase-inventaire-migration.sql`),
visible dans **les mêmes conditions que la carte Achats et
approvisionnement** : aucune nouvelle colonne d'activation, seul
`businesses.module_achats_actif` (ci-dessus) est relu. Numérotation
`INV-0001` par boutique, même mécanisme par compteur
(`businesses.next_numero_inventaire`) que `REC-xxxx`, et même technique
de verrouillage après validation (trigger non-`security definer`, pour
que `current_user` distingue un appel direct du client d'une écriture
interne par une fonction `security definer`) que les réceptions.

**Création** (`creer_inventaire(p_categorie_ids)`, SECURITY DEFINER) :
périmètre « tous les articles » (`p_categorie_ids` nul) ou une liste de
catégories choisies — génère aussitôt une ligne par article du périmètre
avec son **stock réel actuel figé** dans `inventaire_lignes.stock_debut`,
jamais réécrit ensuite. **Un seul brouillon à la fois par boutique**,
appliqué par un **index unique partiel**
(`create unique index ... on inventaires (business_id) where statut =
'brouillon'`) — pas une simple vérification applicative, une seconde
ligne `'brouillon'` pour la même boutique est rejetée par Postgres lui-même,
y compris via un appel direct à l'API. Un brouillon reste modifiable
(saisie de la quantité comptée et d'une remarque, ligne par ligne, chaque
champ enregistré à son propre `onBlur` — jamais perdu au rechargement) et
supprimable tant qu'il n'est pas validé ; validé, plus aucune modification
n'est possible (vérifié par les mêmes déclencheurs non-`security definer`
que pour les réceptions).

**Validation** (`valider_inventaire(p_inventaire_id, p_confirmer_ecarts_stock)`,
SECURITY DEFINER, vérifie `owner_id = auth.uid()` comme
`valider_reception()`) : pour chaque ligne **comptée** uniquement (les
non comptées restent intactes), fixe `articles.stock` à la quantité
comptée après avoir enregistré `stock_validation` (le stock réel juste
avant cette écriture), `ecart` (comptée − stock_validation) et
`cout_moyen_validation` (`prix_achat + frais_annexes`, jamais modifié).
**Le coût moyen n'est jamais touché** — seul le stock l'est — et le stock
théorique (stock réel − quantités réservées par les commandes en attente,
déjà calculé côté app, voir « Stock théorique » plus bas) reste donc
automatiquement juste après validation, sans aucun calcul à dupliquer
ici. `select ... for update` sur l'inventaire sérialise tout double clic,
même principe que `valider_reception()`.

**Stock modifié depuis le démarrage** : si le stock réel d'au moins un
article compté a changé depuis `stock_debut` (une vente livrée ou une
réception validée pendant que l'inventaire était ouvert), la fonction
s'arrête avant toute écriture avec un message sentinelle
(`'STOCK_MODIFIE_DEPUIS_DEBUT'`) que le client reconnaît pour afficher le
détail des articles concernés et demander une confirmation explicite,
avant de rappeler la même fonction avec `p_confirmer_ecarts_stock = true`.
**L'écart est dans tous les cas calculé sur le stock réel actuel**, jamais
sur `stock_debut` — `inventaire_lignes.stock_modifie_depuis_debut`
(booléen) garde une trace de ce cas pour l'historique, même une fois
validé.

**Saisie** (`/inventaire/<id>`, brouillon) : recherche par nom ou code,
filtre « non comptés seulement », miniature/code/nom tronqué au
milieu/catégorie comme la liste du stock. Sert aussi bien à un comptage
direct dans l'app qu'au report d'une fiche papier déjà remplie.

**Fiche d'inventaire imprimable** (PDF A4, brouillon) : colonnes
code/nom/catégorie/« Quantité comptée » et « Remarque » laissées vides à
remplir à la main, plus une colonne Stock **optionnelle** (case à cocher
juste avant le téléchargement — décochée par défaut, pour un comptage à
l'aveugle). Une fois validé, **rapport d'écarts** distinct : uniquement
les articles dont l'écart est non nul, avec la valeur de chacun (écart ×
coût moyen au moment de la validation) et le total — **cette valorisation
n'apparaît que dans ce rapport, jamais dans la Trésorerie ni le CA/la
marge**, qui ne lisent ni `inventaires` ni `inventaire_lignes`.

**En-tête de tableau répété sur chaque page** : les deux PDF
d'inventaire peuvent être longs (tous les articles d'une boutique) — un
vrai cas que les autres exports PDF de l'app n'avaient encore jamais
rencontré en pratique. `lib/pdfExport.js` (`capturerPages()`) gagne donc
une capacité générique : un élément marqué `.sb-pdf-repeat-header`
(ici le `<thead>`) est redécoupé depuis le canvas déjà capturé et
redessiné en haut de chaque page suivante, le budget de hauteur de ces
pages-là étant réduit d'autant — un document sans ce marqueur se comporte
exactement comme avant (`headerCanvas` reste `null`), aucune régression
sur les PDF existants. À cette occasion, un oubli réel a été corrigé sur
plusieurs tableaux déjà en place (bon de réception, revenus Doka,
trésorerie, rapport de stock) : leurs lignes n'étaient pas marquées
`.sb-pdf-no-split`, le seul marqueur que `capturerPages()` consulte pour
ne jamais couper une ligne en plein milieu entre deux pages — un simple
`break-inside: avoid` en CSS ne protège que l'impression native
(Ctrl+P), jamais ce chemin d'export (capture + découpe d'image).
*(`genererPdfBlob()`, cité ici à l'origine, a depuis été retiré avec
`exporterPdf()` — voir la section « Aperçu avant impression... » plus
bas : `capturerPages()` reste la fonction qui porte cette logique.)*

**Historique** (`/inventaire`, pagination à 10) : numéro, date,
périmètre, nombre d'articles comptés, nombre d'écarts, statut. Tant qu'un
brouillon existe pour la boutique, le bouton « Nouvel inventaire »
devient « Reprendre le brouillon » plutôt que de laisser l'erreur de
l'index unique remonter sans contexte.

## Désactivation des articles (plutôt qu'une suppression)

Même principe que les clients (`supabase-clients-actif-migration.sql`,
voir plus haut) — `articles.actif` (booléen, vrai par défaut,
`supabase-articles-actif-migration.sql`) — mais avec des garde-fous
propres au stock, puisqu'un article reste engagé dans bien plus
d'écrans qu'un client. Les catégories, elles, n'ont jamais eu de
désactivation : `removeCategory()` (`app/(app)/articles/page.js`) reste
une vraie suppression, refusée si au moins un article y est encore
rattaché — rien à reprendre de ce côté-là.

**Désactiver** (`desactiver_article(p_article_id)`, SECURITY DEFINER,
vérifie elle-même la boutique de l'appelant comme `valider_reception()`)
: refusée, message explicite à l'appui, si l'article figure encore dans
au moins une commande **en attente** de livraison (ni livrée, ni
annulée) — numéro(s) de commande concerné(s) listés dans le message
lui-même (`string_agg`), pas besoin d'une seconde requête pour les
afficher. Un acompte versé ne change rien à cette règle : il atteste
seulement financièrement une réservation déjà portée par le simple
statut `'en_attente'` (voir « Acomptes sur commande » plus haut) — aucun
cas où un article serait réservé par un acompte sans être par ailleurs
dans une commande en attente. **Réactiver**, à l'inverse, ne vérifie
rien : un simple `update articles set actif = true`, suffisant puisque
rien d'autre n'a été modifié à la désactivation — code `ART-xxxx`, coût
moyen et stock restent tels quels, l'article retrouve donc exactement
son état précédent.

**Côté `app/(app)/articles/[id]/page.js`** : badge « Désactivé » à côté
du nom, bouton qui bascule en trois états — « Réactiver » si déjà
désactivé, « Désactiver » (confirmation via `ConfirmDialog`, avec un
avertissement non bloquant si `stock > 0` : « Cet article a encore X en
stock ») si l'article a déjà été vendu au moins une fois (peu importe le
statut de ces commandes), sinon « Supprimer » reste proposé tel quel —
la suppression réelle (`DELETE`) est de toute façon déjà sans risque
dans ce dernier cas, la contrainte de clé étrangère sur
`commande_lignes` n'ayant jamais rien à bloquer. Exactement le même
arbitrage que `app/(app)/clients/[id]/page.js`.

**Dans la liste** (`app/(app)/articles/page.js`) : un filtre à trois
options — Actifs (par défaut), Désactivés, Tous les statuts — partagé par
`appliquerFiltresArticles()` avec la recherche et le filtre catégorie
déjà en place, donc par la pagination, le compteur, l'export Excel, le
PDF et l'agrégat de marge totale affiché en bas de page : ouvrir
« Désactivés » montre la marge immobilisée dans leur stock restant, pas
celle des articles actifs. Une colonne Statut (badge Actif/Désactivé)
s'ajoute à la table, dans ce filtre comme dans les deux autres.
**Isolé des catégories dans un menu déroulant dédié** (`.sb-filtre-statut`,
corrigé après coup — voir « Corrections visuelles » plus bas) : un statut
n'est pas une catégorie, les deux ne doivent jamais apparaître comme des
pastilles interchangeables sur la même ligne.

**Exclu partout où un article se vend ou se réceptionne**, toujours en
filtrant la requête `articles` à la source plutôt qu'en grisant une
option déjà affichée (contrairement au stock épuisé, lui toujours
visible mais désactivé dans le sélecteur) — Nouvelle commande, modifier
une commande (nouvelles lignes seulement, voir plus bas), catalogue,
sélection d'article d'une nouvelle réception, périmètre d'un nouvel
inventaire (`creer_inventaire()`, redéfinie dans la même migration), et
indicateurs de stock/alertes du tableau de bord. **Historique
intact** : commandes et confirmations déjà imprimées gardent le nom et
la photo d'origine de l'article (déjà lus par jointure au moment de la
commande, jamais par une requête `articles` filtrée après coup), tout
comme les réceptions et inventaires déjà validés, la trésorerie et les
marges déjà calculées.

**Piège évité dans `app/(app)/commandes/[id]/page.js`** (modifier une
commande déjà en attente) : filtrer la requête `articles` à la source,
comme ailleurs, aurait fait disparaître la résolution du prix/coût des
lignes **déjà présentes** dans la commande dès qu'un article y figurant
est désactivé entre-temps — `editTotalCa`/`editTotalMarge` les auraient
silencieusement comptées pour 0, et `validerEdition()` aurait tout
simplement planté sur un `article introuvable`. La requête de base reste
donc volontairement non filtrée ; seul un sous-ensemble dérivé,
`articlesVendables` (`actif` et prix de vente définis), est transmis à
l'`ArticleSelect` servant à choisir un **nouvel** article à ajouter — les
lignes déjà présentes continuent de résoudre leur prix via la liste
complète, quel que soit l'état actuel de leur article.

**Règle appliquée aussi côté base de données**, pour qu'un appel direct
à l'API ne puisse pas contourner l'écran de sélection : un trigger
`BEFORE INSERT` sur `commande_lignes` et un autre sur `reception_lignes`
refusent tous les deux l'ajout d'une ligne référençant un article
désactivé, message explicite à l'appui. Ni l'un ni l'autre n'a besoin de
`SECURITY DEFINER` — une simple lecture de `articles.actif`, déjà permise
par la policy RLS existante pour la propriétaire de la boutique.

**Vérifié avec PostgreSQL local** (les deux migrations rejouées sur une
copie complète du schéma cumulatif de l'app, voir plus bas) : désactiver
un article utilisé uniquement dans une commande livrée réussit ;
désactiver un article encore dans une commande en attente échoue avec le
numéro de la commande dans le message ; réactiver restaure l'état
exact ; un `insert` direct dans `commande_lignes`/`reception_lignes` sur
un article désactivé est rejeté par le trigger ; `creer_inventaire()`
exclut bien l'article désactivé du nombre de lignes générées.

## Prix de vente modifiable uniquement depuis la carte Article

Avant ce changement, créer un nouvel article depuis une réception
(`app/(app)/achats/[id]/page.js`, mode « Nouvel article ») demandait
aussi son prix de vente, enregistré sur `reception_lignes.prix_vente`
puis recopié tel quel sur le nouvel article par `valider_reception()`
(`coalesce(v_ligne.prix_vente, 0)`) — le seul endroit de tout le module
Achats où un prix de VENTE (pas d'achat) pouvait être saisi, en
contradiction avec la règle voulue : ce prix ne se décide que dans la
carte Article.

**Retiré du formulaire de réception** (`supabase-articles-prix-vente-
migration.sql`) : `articles.prix_vente` devient nullable (`alter column
... drop not null`, `drop default`) — `null` signifie désormais « à
définir », distinct d'un 0 qui resterait un prix explicite s'il était un
jour saisi ainsi depuis la carte Article. `valider_reception()` est
redéfinie à l'identique sauf sur un point : la création d'un nouvel
article n'écrit plus du tout de `prix_vente` (colonne retirée de la
liste insérée, valeur par défaut de la colonne : `null`). Le champ
correspondant disparaît du formulaire de réception (`LIGNE_VIDE`,
payload envoyé, JSX) ; ce module ne permet plus nulle part de saisir ou
modifier un prix de vente, module actif ou non.

**`reception_lignes.prix_vente` reste en base** pour les lignes déjà
enregistrées (compatibilité, réceptions déjà validées inchangées), mais
plus aucune **nouvelle** ligne ne peut la renseigner — impossible de
poser un simple `check` ici (des lignes historiques ont déjà une valeur
non nulle), d'où un trigger `BEFORE INSERT` qui ne s'applique qu'aux
nouvelles lignes et laisse l'historique strictement intact.

**Dans la carte Article** (`app/(app)/articles/[id]/page.js`) : le prix
de vente reste le seul prix modifiable à la main, quel que soit l'état
du module Achats — coût d'achat et coût moyen restent calculés
uniquement par les réceptions, règle déjà en place (voir « Coût moyen
pondéré » plus haut), inchangée. Le champ accepte désormais d'être
laissé vide (`editForm.prix_vente.trim() === "" ? null : Number(...)`),
avec une note sous le champ l'indiquant explicitement.

**Badge « Prix de vente à définir »** tant que `prix_vente` est `null` —
dans la fiche (à la place du montant, dans le champ Vente) et dans la
liste (même colonne, même badge ; la colonne Marge réelle affiche un
simple tiret plutôt qu'une marge négative trompeuse qui traiterait
silencieusement le prix comme 0). Même logique pour l'agrégat de marge
totale en bas de la liste des articles : un article sans prix de vente
défini contribue pour 0, jamais une marge négative. Le PDF du stock
affiche « (à définir) » en toutes lettres à la place du montant — aucun
badge coloré à l'impression, comme pour tous les autres documents de
l'app.

**Exclu de la recherche et du catalogue tant que le prix n'est pas
défini** : Nouvelle commande (sections vendus et offerts, qui partagent
la même liste filtrée) et le catalogue partageable/imprimable — même
filtre que les articles désactivés, un article peut cumuler les deux
raisons d'être exclu. La réception, elle, n'applique aucun filtre sur le
prix de vente : recevoir du stock n'a pas besoin d'un prix de vente déjà
connu.

**Règle appliquée aussi côté base de données** : un trigger `BEFORE
INSERT` sur `commande_lignes`, indépendant de celui qui vérifie
`actif` (chacun ne vérifie qu'une seule condition), refuse toute ligne
référençant un article dont `prix_vente` est `null` — qu'elle soit
vendue ou offerte, message explicite à l'appui.

**Message après validation d'une réception** : si elle contenait des
lignes « nouvel article » (`nom_nouvel_article` non vide), un bandeau
apparaît sous les actions avec un lien direct vers la fiche de chacun
des articles créés, pour y renseigner leur prix de vente tout de suite —
`charger()` renvoie désormais les lignes rechargées pour construire ce
bandeau sans requête supplémentaire.

**Compatibilité** : les articles existants gardent leur prix de vente
actuel, jamais touché par cette migration (`alter column` ne modifie que
la contrainte, pas les valeurs). Les réceptions déjà validées ne
changent pas. Module Achats inactif : comportement inchangé, ce module
n'a jamais permis de saisir un prix de vente ailleurs que dans la carte
Article.

**Vérifié avec PostgreSQL local** : créer une ligne « nouvel article »
sans prix de vente réussit, puis valider la réception crée bien
l'article avec `prix_vente` à `null` ; un `insert` direct dans
`reception_lignes` avec un `prix_vente` renseigné est rejeté par le
trigger, de même qu'un `insert` direct dans `commande_lignes` référençant
un article sans prix de vente défini.

## Coût de revient affiché comme un seul montant

Avant ce changement, la fiche article et la liste des articles
affichaient côte à côte deux colonnes distinctes — « Achat » et « Frais
annexes » — là où l'utilisateur n'a besoin de connaître qu'un seul
chiffre : ce qu'un article lui a réellement coûté, pour le comparer
directement à son prix de vente. Purement un changement d'affichage,
aucune migration SQL et aucun nouveau champ : `articles.prix_achat` et
`articles.frais_annexes` restent exactement les deux colonnes déjà en
place (chacune sa propre moyenne pondérée, voir « Coût moyen pondéré » et
« Achats et approvisionnement » plus haut), seule leur présentation est
regroupée.

**Coût de revient = `prix_achat + frais_annexes`**, partout où un seul
montant est affiché. Cette somme est déjà exactement ce que
`valider_reception()` répartit ligne par ligne (`cout_revient_unitaire =
cout_unitaire + frais_repartis / quantité`) et ce que l'ancien
réapprovisionnement manuel (`appliquer_cout_moyen_pondere()`) pondère
séparément pour chaque champ : qu'un article soit alimenté par des
réceptions, par l'ancien réapprovisionnement, ou que ses frais annexes
aient été saisis une fois pour toutes à la main (articles plus anciens,
module Achats inactif), les deux colonnes s'additionnent toujours pour
donner le même coût de revient que celui réellement utilisé dans la
marge — aucune distinction de calcul à faire selon l'origine de
l'article, la somme est la seule formule nécessaire.

**Fiche article** (`app/(app)/articles/[id]/page.js`) : les deux
`DetailField` « Achat » et « Frais annexes » sont remplacés par un seul,
« Coût de revient ». Dans le formulaire d'édition, quand le module Achats
est actif, les deux champs désactivés (lecture seule, coût non
modifiable à la main) sont pareillement fusionnés en un seul champ « Coût
de revient » désactivé, avec la même note explicative dessous. Quand le
module Achats est inactif, les deux champs **restent séparés et
modifiables** — c'est là le point de saisie manuel du coût, pas un simple
affichage, et la règle métier (coûts non modifiables à la main une fois
le module actif, calcul uniquement par les réceptions) ne change pas.

**Liste des articles** (`app/(app)/articles/page.js`) : même fusion pour
la colonne du tableau principal (« Achat » + « Frais annexes » →
« Coût de revient ») et pour l'export Excel. La seconde table de cette
page, « Marge réelle sur le stock actuel », affichait déjà une colonne
`coutReel` regroupant les deux valeurs (`a.prix_achat + (a.frais_annexes
|| 0)`) — elle n'a pas changé de calcul, seul son libellé devient « Coût
de revient / unité » pour employer partout le même terme. Le rapport PDF
du stock n'affiche de toute façon aucune donnée de coût ni de marge
(volontairement limité à 5 colonnes, voir plus bas) : rien à y changer.

**Le détail d'une réception ne change pas**
(`app/(app)/achats/[id]/page.js`) : coût d'achat unitaire, frais
répartis et coût de revient unitaire restent affichés ligne par ligne,
séparément — ces écrans servent justement à vérifier comment le coût de
revient final a été obtenu, le détail y reste donc nécessaire.

**Vérification de la formule de marge (point de contrôle demandé) :
aucun double comptage trouvé.** La règle reste `marge réelle = prix de
vente − prix d'achat − frais annexes`
(`app/(app)/nouvelle/page.js`, `app/(app)/commandes/[id]/page.js`,
`app/(app)/articles/[id]/page.js`, `app/(app)/articles/page.js`). Cette
formule soustrait `prix_achat` et `frais_annexes` séparément, chacun une
seule fois — jamais le « coût de revient » déjà sommé puis `frais_annexes`
une seconde fois — précisément parce que ces deux colonnes ne se
recouvrent jamais : `prix_achat` ne contient que la moyenne pondérée des
coûts d'achat des lots, `frais_annexes` que la moyenne pondérée des frais
répartis, les deux calculées indépendamment à chaque réception
(`calculer_cout_moyen_pondere()` appelée une fois pour chaque champ dans
`valider_reception()`). Additionner les deux donne le coût de revient
affiché ; les soustraire toutes les deux du prix de vente donne la marge
réelle — la même opération vue sous deux angles, sans qu'aucun montant ne
soit compté deux fois. Le tableau de bord, la trésorerie et le rapport
hebdomadaire n'ont pas été touchés : ils additionnent uniquement
`commandes.marge`, déjà figée par ligne de commande au moment de sa
création (`commande_lignes.prix_achat`/`frais_annexes` captés à cet
instant précis, jamais recalculés à la livraison) — les commandes déjà
livrées conservent donc leurs valeurs historiques exactes, sans aucun
recalcul rétroactif introduit par ce changement.

**Vérifié** : article alimenté par une réception à frais groupés — le
coût de revient affiché sur sa fiche égale exactement le
`cout_revient_unitaire` calculé ligne par ligne dans le détail de cette
réception ; réception à frais non groupés — même égalité ; article plus
ancien avec `frais_annexes` saisis séparément (module Achats inactif) —
coût de revient = somme des deux champs, comme pour tout autre article ;
marge d'une commande nouvellement créée — aucun double comptage, vérifié
par relecture de la formule et par un essai sur un article avec frais
annexes non nuls ; commandes déjà livrées avant ce changement — valeurs
historiques inchangées, `commande_lignes` jamais retouchée ; liste, export
Excel et fiche — même montant affiché pour un même article ; réception
ultérieure sur un article existant — le coût de revient affiché se met à
jour avec le nouveau coût moyen pondéré, exactement comme avant pour
`prix_achat`/`frais_annexes` pris séparément.

## Troncature des noms d'article à l'écran et à l'impression

`lib/format.js` → `tronquerMilieuNom(nom, maxLen)` : raccourcit un nom
trop long **au milieu**, jamais à la fin, pour que la fin du nom — presque
toujours la couleur/variante pour les articles vendus dans cette app
(« Blond », « (Marron / Noir) »...) — reste toujours lisible plutôt que
masquée par la troncature. « Perruque Lace Front 20 Pouces Naturelle
Blond » devient « Perruque Lace Front 20… Blond ». Seuil par défaut à
l'écran : `LONGUEUR_NOM_ECRAN = 40` (`lib/format.js`), surchargeable par
appel pour un contexte particulier (ex. 28 caractères dans les libellés
de `ArticleSelect.js`, qui partagent déjà la ligne avec le code article,
le prix et le stock disponible) ou pour un document imprimé (voir plus
bas).

**`.sb-nom-tronque`** (`app/globals.css`) : filet de sécurité CSS
(`white-space: nowrap`, `overflow: hidden`, `text-overflow: ellipsis`) —
si l'estimation en caractères ne correspond malgré tout pas exactement à
la largeur réellement disponible (police, zoom, largeur de colonne
variable), le navigateur coupe proprement avec ses propres points de
suspension plutôt que de déborder sur une 2e ligne ou hors de sa
cellule/son conteneur. `title={nom complet}` posé à chaque endroit
raccourci à l'écran — infobulle au survol sur ordinateur, seul moyen
simple de retrouver le nom complet sans naviguer ailleurs (absent des
documents imprimés ci-dessous : une infobulle n'a aucun sens sur papier
ou dans un PDF).

**Où c'est appliqué à l'écran** : liste du stock (`/articles`), tableau
« Marge réelle sur le stock actuel », historique des
réapprovisionnements (global et par article), tableaux d'articles
sélectionnés et libellés `ArticleSelect.js` (Nouvelle commande,
modification d'une commande, réapprovisionnement), tableau « Articles »
d'une commande (vue et édition), classement des produits les plus vendus
(Statistiques).

**Jamais appliqué** : fiche détaillée de l'article (nom complet toujours
affiché en entier — c'est justement l'endroit prévu pour le consulter
sans troncature), pages de détail en général, ticker d'alertes de stock
faible du Dashboard (bannière défilante — déjà conçue pour révéler le nom
en entier au fil du défilement, une troncature y serait contre-productive),
et le message WhatsApp texte de la confirmation de commande (pas de
contrainte de largeur de colonne dans une conversation WhatsApp — seul le
PDF joint, voir plus bas, applique la règle). Le nom complet reste de
toute façon **toujours enregistré tel quel en base de données** : seul
l'affichage à ces endroits précis est raccourci.

### À l'impression et dans les PDF

Même mécanisme (`tronquerMilieuNom`, `.sb-nom-tronque`), étendu à tous les
documents imprimés ou exportés en PDF listant des noms d'article —
**sauf les exports Excel**, qui gardent toujours le nom complet (fichiers
de données destinés à être retravaillés, pas des documents de lecture à
largeur fixe). Chaque document a son propre seuil `LONGUEUR_NOM_IMPRESSION`
(constante locale au fichier, même nom partout pour un repérage facile),
calibré par capture d'écran (`page.emulateMedia('print')`) sur la largeur
réellement disponible pour la colonne Article une fois les autres
colonnes réservées — pas une estimation théorique, une mesure empirique,
tant les mises en page diffèrent d'un document à l'autre :

- **Catalogue imprimé** (`app/(app)/catalogue/page.js`) : 52 — grille de
  fiches, une seule colonne par carte, le document le plus généreux.
- **Confirmation de commande imprimée/PDF** (`components/Receipt.js`,
  `LONGUEUR_NOM_IMPRESSION = 42`) : table à 5 colonnes (photo, article,
  prix unitaire, quantité, sous-total) sur une page A4 pleine largeur —
  s'applique aussi bien aux articles vendus qu'aux cadeaux offerts
  (`lignesOffertes`). L'aperçu à l'écran (modale avant impression/envoi)
  applique sa propre troncature, plus courte (`LONGUEUR_NOM_APERCU = 22`)
  : la modale ne fait que 380px et, pour un cadeau offert, partage sa
  ligne avec le badge `CadeauBadge`, plus large qu'un simple montant — un
  seuil unique pour les deux sections (vendus/offerts) évite une
  retroncature CSS qui ferait perdre la fin du nom sur la ligne la plus
  serrée (cadeau offert, sur mobile).
- **Rapport de stock imprimé/PDF** (`app/(app)/articles/page.js`,
  `LONGUEUR_NOM_IMPRESSION = 45`) : table à seulement 5 colonnes (photo,
  code, article, vente, stock — voir « Rapport de stock imprimé/PDF
  simplifié » plus bas), ce qui laisse à la colonne Article nettement
  plus de place qu'un tableau chargé de colonnes supplémentaires.

Chaque `<td>` concerné porte aussi un `max-width` (en plus de la classe
`.sb-nom-tronque`) : un vrai filet de sécurité, volontairement plus large
que le rendu attendu de la chaîne déjà tronquée par JS, jamais une
contrainte qui la retronquerait en plus — un `max-width` trop serré ferait
perdre la fin du nom (couleur/variante) à la troncature CSS, qui coupe
toujours à la fin et jamais au milieu contrairement à `tronquerMilieuNom()`
(piège rencontré et corrigé pendant le calibrage : un premier essai avec
un `max-width` trop étroit faisait disparaître le « (Lot de 3) » ou la
couleur en fin de nom malgré une troncature JS déjà appliquée).

**Pagination** : `.sb-receipt-print-table tr` avait déjà `break-inside:
avoid` (aucune ligne coupée en plein milieu entre deux pages) ; la même
règle, qui manquait sur `.sb-stock-print-table tr`, a été ajoutée par
cohérence — un rapport de stock avec beaucoup d'articles peut tout autant
déborder sur plusieurs pages qu'une confirmation de commande avec
beaucoup de lignes. Vérifié avec un PDF de test à 40 articles + 21 lignes
de commande (5 pages) : aucune ligne coupée, en-têtes de colonnes répétés
en haut de chaque nouvelle page (comportement natif du navigateur).

**Mise en page identique d'un appareil à l'autre** : les conteneurs
d'impression (`.sb-receipt-print`, `.sb-stock-print`) sont bornés à
`max-width: 178mm` (largeur imprimable d'une page A4), indépendamment du
viewport d'origine — vérifié par capture d'écran en émulation
`@media print` à 1280px (ordinateur) et 390px (téléphone) : rendu
visuellement identique au pixel près dans les deux cas.

### Rapport de stock imprimé/PDF simplifié

Volontairement limité à **5 colonnes** — photo (miniature, ou pictogramme
par défaut `ImageIcon` si l'article n'en a pas, même motif que
`ArticleSelect.js`/`components/Receipt.js`), code article, nom (tronqué,
voir ci-dessus), prix de vente, stock réel — pour un document à
distribuer ou archiver sans y exposer de donnée de coût ni de
rentabilité : prix d'achat, frais annexes, marge, catégorie, stock
théorique, seuil d'alerte et unité en sont tous absents, contrairement à
l'ancienne version de ce tableau (7 colonnes) et contrairement à l'export
Excel du stock (`exporterExcel`, inchangé), qui lui garde toutes ses
colonnes puisque c'est un fichier de travail, pas un document à
distribuer. Respecte déjà le filtre de catégorie et la recherche actifs
au moment du clic (`appliquerFiltresArticles`, requête dédiée à tout le
stock filtré partagée avec `exporterExcel`, jamais seulement la page
affichée).

**Rupture de stock en rouge** : quand `a.stock <= 0`, la quantité est
affichée dans la même teinte que `--coral` (thème clair), recopiée en dur
(`COULEUR_RUPTURE_IMPRESSION`, comme toutes les couleurs des documents
imprimés de cette app — jamais de variable CSS, un document imprimé reste
toujours sur fond blanc indépendamment du mode sombre de l'app) —
**appliquée au texte lui-même** (`color`), jamais à un fond
(`background`), pour s'imprimer correctement même avec l'option
« graphiques d'arrière-plan » désactivée dans le navigateur, qui
n'imprime alors aucune couleur de fond mais respecte toujours la couleur
du texte. Les autres quantités gardent la couleur normale du document
(`color` non précisé, hérite du noir par défaut).

**Déclenchement de l'impression, fiabilisé** : contrairement aux autres
documents imprimés de l'app (contenu toujours présent dans le DOM,
simplement masqué par CSS hors de `@media print`), celui du stock exige
une requête Supabase avant de pouvoir afficher quoi que ce soit — le
portail `.sb-stock-print` ne se monte qu'une fois `printRows` renseigné.
`imprimerStock()` enchaînait auparavant un `await` réseau puis
`setPrintRows(...)`, avec `window.print()` déclenché séparément depuis un
`useEffect` + `requestAnimationFrame` au prochain rendu — une indirection
en plus entre le clic d'origine et `window.print()`, et surtout aucune
gestion d'erreur : la moindre requête en échec (réseau, session expirée)
laissait le bouton sembler ne rien faire, sans aucun message. Désormais,
`flushSync(() => setPrintRows(data || []))` force React à committer
`printRows` de façon synchrone, et `window.print()` suit immédiatement
dans le **même tick** plutôt que dans un effect séparé ; toute erreur de
la requête est explicitement attrapée et affichée
(`articles.impressionError`) au lieu d'échouer en silence.

### Alignement des colonnes dans les PDF

Règle commune à tous les tableaux imprimés : libellés alignés à gauche,
montants alignés à droite (`text-align: right`, posé à la fois sur le
`<th>` et sur chaque `<td>` de la colonne — l'un sans l'autre désaligne
l'en-tête par rapport aux valeurs). Deux vrais désalignements trouvés et
corrigés :

- **Trésorerie** (`app/(app)/tresorerie/page.js`,
  `.sb-tresorerie-print-table`) : les colonnes CA et Marge n'avaient
  jamais reçu `text-align: right`, ni sur l'en-tête ni sur les cellules —
  alignées à gauche par défaut comme la colonne Mois, au lieu d'être
  alignées à droite comme toute colonne de montant.
- **Revenus Doka** (`app/(app)/admin/page.js`,
  `.sb-revenus-print-table`) : même défaut sur la colonne Montant. La
  colonne Date de validation reste alignée à gauche par défaut (une date
  n'est pas un montant).

Un troisième point, plus une question de cohérence que d'oubli :
la colonne Quantité de la confirmation de commande imprimée/PDF
(`components/Receipt.js`, tableaux vendus et cadeaux offerts) était
centrée (`text-align: center`) alors que toutes les colonnes voisines
(prix unitaire, sous-total) sont alignées à droite — un nombre au milieu
de colonnes de montants alignées à droite rompt la grille verticale.
Alignée à droite comme le reste, pour une colonne de chiffres
parfaitement verticale du haut en bas du tableau.

Plutôt que des boutons d'action collés sur chaque ligne (petits boutons
`padding: 4px 8px`, plusieurs par ligne, difficiles à toucher sans erreur
sur téléphone), Commandes, Stock et Clients suivent tous les trois le même
schéma : la ligne du tableau ne garde que les informations essentielles et
devient elle-même cliquable/tactile (`className="sb-row-clickable"`,
`onClick` → `router.push(...)`) vers une vraie page de détail —
`app/(app)/commandes/[id]/page.js`, `app/(app)/articles/[id]/page.js`,
`app/(app)/clients/[id]/page.js` — pas une fenêtre modale : navigation
complète, historique du navigateur inclus, cohérente sur ordinateur comme
sur téléphone.

Chaque page de détail affiche toutes les informations (client/articles/
livraison/paiement pour une commande, photo/prix/stock pour un article,
coordonnées/statistiques pour un client) et regroupe les actions dans une
rangée bien espacée (`.sb-detail-actions`, `padding: 10px 18px` par
bouton, `gap: 10px`) en bas de page — Livré/Modifier/Annuler/Imprimer-PDF
pour une commande, Réappro./Modifier/Supprimer pour un article, Modifier/
Réactiver-Désactiver/Supprimer pour un client. Un lien de retour
(`.sb-back-link`, flèche + libellé) en haut de chaque page ramène à la
liste. Les modales de modification/réapprovisionnement elles-mêmes
restent des modales (pattern déjà établi, pas concerné par le problème des
boutons collés) — seule la navigation *vers* le détail change.

Les listes elles-mêmes se sont allégées en conséquence : plus de logique
d'édition/suppression/changement de statut sur les pages liste
(`commandes/page.js`, `articles/page.js`, `clients/page.js`), qui ne
gardent que chargement paginé, recherche/filtres et export Excel. La liste
Commandes a aussi perdu ses colonnes Articles et Marge réelle (déplacées
sur la page de détail) pour ne garder que numéro/date/client/statut/CA.

`app/(app)/commandes/[id]/page.js` et `app/(app)/articles/[id]/page.js`
rechargent leurs propres listes de référence (clients/articles/zones pour
l'édition d'une commande ; catégories pour un article) plutôt que de les
recevoir de la page liste, dont ils sont maintenant complètement
indépendants — chacun peut être ouvert directement par son URL.

## Alignement des tableaux et listes

Cinq défauts constatés sur la liste des articles (code qui revenait à la
ligne, bordure pointillée décalée, alignement vertical incohérent dans
une même ligne, « Sans catégorie » sur deux lignes, miniature clignée sur
le bord) venaient de deux causes précises, communes à la quasi-totalité
des tableaux de l'app — corrigées une seule fois dans `app/globals.css`
plutôt que reprises tableau par tableau :

- **`.sb-nom-tronque` posée directement sur un `<td>`** (très largement
  majoritaire, voir « Troncature des noms d'article » ci-dessus) :
  `display: block` sortait ce `<td>` de la mise en page de tableau — il
  ne s'étirait plus à la hauteur de la ligne et ignorait
  `vertical-align`, d'où une bordure de séparation dessinée plus haut que
  celle des autres cellules et un contenu collé en haut plutôt que
  centré. `td.sb-nom-tronque, th.sb-nom-tronque { display: table-cell; }`
  rétablit un comportement de cellule normal — `overflow`/`white-space`/
  `text-overflow` (la troncature elle-même) n'ont jamais eu besoin de
  `display: block` pour s'appliquer, seul l'usage sur un `<span>`/`<p>`
  en dehors d'un tableau (ex. fiche article) en avait réellement besoin,
  et le garde toujours.
- **`.sb-mono` sans `white-space: nowrap`** : un code (`ART-0023`), un
  montant ou une quantité pouvait revenir à la ligne au milieu dans une
  colonne un peu étroite. `.sb-mono` ne sert jamais à un texte libre —
  uniquement des valeurs courtes par nature (codes, numéros, montants,
  téléphone) — `white-space: nowrap` y est donc sans risque pour tout
  l'historique des appels existants.

**Trois endroits avaient la même cause, en plus directe** :
`display: "flex"` posé en style inline sur le `<td>` lui-même (plutôt que
sur un `<div>` à l'intérieur), pour aligner un nom d'article tronqué à
côté d'un badge « Offert »/« Cadeau » (lignes de commande,
`app/(app)/commandes/[id]/page.js` ×2, `app/(app)/nouvelle/page.js`) —
même symptôme, même correctif (le `<td>` redevient une cellule normale,
le flex ne s'applique plus qu'au `<div>` qui l'entoure).

**Colonnes chiffrées non alignées à droite** : plusieurs tableaux
laissaient leurs colonnes montants/quantités alignées à gauche par
défaut (liste des articles, commandes, tableaux de bord, clients,
trésorerie, achats, administration, abonnements), contrairement à la
convention déjà suivie ailleurs (lignes de commande, acomptes, rapports
imprimés). `text-align: right` ajouté sur l'en-tête et la cellule de
chaque colonne concernée, partout où ce n'était pas déjà le cas — jamais
sur une quantité déjà volontairement centrée (ex. tableau des lignes
vendues de la confirmation de commande), laissée inchangée. Catégorie,
nom de client/boutique/fournisseur et adresse e-mail reçoivent
`.sb-nom-tronque` là où ils ne l'avaient pas encore, pour la même raison
que les noms d'article (une seule ligne, jamais de retour à la ligne
indésirable).

**Miniature d'article dans la liste du stock** : largeur de colonne
désormais réservée explicitement (`width: 48` sur l'en-tête), comme déjà
pratiqué pour le même composant `.sb-thumb-upload` dans le tableau des
lignes d'une commande — la largeur réellement nécessaire (miniature +
remplissage) n'était pas garantie quand le tableau devait se compresser
pour tenir dans la largeur disponible.

Aucun de ces correctifs ne touche la mise en page des PDF/exports
imprimés eux-mêmes (déjà corrigée dans un cycle précédent, voir
« À l'impression et dans les PDF » ci-dessus) — seul le correctif
`.sb-nom-tronque`/`.sb-mono` s'y applique aussi automatiquement, les deux
classes étant partagées entre l'écran et l'impression.

## Historique client enrichi

Sur `app/(app)/clients/[id]/page.js`, deux nouveaux champs dans la grille
de détail (« Dernier achat », « Produit favori »), calculés à partir des
`commande_lignes` de ce client — uniquement celles dont la commande
est `statut = 'livree'`, comme partout ailleurs dans l'app (une commande
en attente ou annulée n'a jamais été réellement « achetée »). Requête
dédiée (en plus de celle, déjà existante, qui alimente le nombre de
commandes/total achats) : jointure `commande_lignes -> commandes!inner(...)`
identique à celle déjà utilisée pour le stock réservé
(`app/(app)/articles/[id]/page.js`), avec `articles(nom)` en plus pour
connaître le nom de chaque article acheté. Le dernier achat est la date
`created_at` la plus récente parmi ces lignes ; le produit favori est
l'article dont la somme des `quantite` sur l'ensemble de l'historique est
la plus élevée (pas seulement le plus récent, ni le plus cher — le plus
souvent racheté). Aucune de ces deux valeurs n'est stockée : recalculée à
chaque ouverture de la fiche, à partir des données déjà en base.

## Statistiques des produits les plus vendus

Page dédiée `app/(app)/statistiques/page.js` plutôt qu'une carte de plus
sur un Dashboard déjà chargé — le sujet (« quoi remettre en avant, quoi
arrêter de stocker ») mérite un espace propre, pas un encart parmi
d'autres. **Point d'accès** : un bouton « Voir les statistiques »
(`TrendingUp`) dans l'en-tête de Stock/Articles (`app/(app)/articles/page.js`),
pas d'entrée dans le menu latéral — ce classement de produits est
directement lié à la gestion du stock (savoir quoi remettre en avant,
quoi arrêter de stocker), donc rattaché à ce module plutôt qu'ajouté comme
une neuvième entrée de navigation pour une fonctionnalité encore annexe ;
`components/Sidebar.js` reste inchangé sinon. La page elle-même
(`/statistiques`) n'est pas modifiée par ce déplacement — toujours
directement accessible par son URL. Classement des articles par
quantité totale vendue, uniquement sur les commandes livrées, avec un
sélecteur de période à 3 choix (Mois / Trimestre / Année) — délibérément
différent du sélecteur à 5 choix de Trésorerie (qui a en plus Semaine et
Semestre) : demande explicite, pour rester simple sur une page qui ne
montre qu'un classement, pas une évolution dans le temps. Même principe
de fenêtre
« glissante » en mois que `PERIODE_MOIS` de `app/(app)/tresorerie/page.js`
(ex. Trimestre = les 3 derniers mois à partir d'aujourd'hui), pas calée
sur le calendrier. Une seule requête au chargement (toutes les
`commande_lignes` livrées de la boutique, jointes à `commandes` et
`articles(nom)`), le changement de période ne fait que refiltrer et
ré-agréger côté client (`useMemo`) — pas de nouvel aller-retour réseau à
chaque clic sur le sélecteur.

## Trésorerie

Page dédiée (`/tresorerie`, `app/(app)/tresorerie/page.js`), accessible à
tout commerçant (pas réservée aux admins), pour suivre l'évolution du CA
et de la marge réelle dans le temps — le Dashboard ne montre que le mois
en cours. Ne compte que les commandes au statut `livree`, comme partout
ailleurs dans l'app (Dashboard, Catalogue, marge réelle des Articles) —
jamais les commandes en attente ou annulées.

Trois blocs, alimentés par une seule requête (les commandes livrées des 12
derniers mois glissants) :

- **Totaux cumulés** (CA total, marge totale) sur la période sélectionnée.
- **Graphique** combinant CA et marge (deux barres groupées, via
  `ComposedChart` de `recharts`) avec un sélecteur Semaine / Mois /
  Trimestre / Semestre / Année. « Semaine » détaille par jour les 7
  derniers jours glissants (`buildJoursSemaine()`) — destination de la
  notification hebdomadaire, voir « Rapport hebdomadaire (annonce vers
  Trésorerie) » plus bas, ouverte via `/tresorerie?periode=semaine`.
  « Mois » détaille par semaine (même découpage que l'évolution du
  Dashboard) ; les trois autres découpent par mois et reprennent
  simplement les N derniers mois d'un même tableau de 12 mois calculé une
  fois — Trimestre = les 3 derniers, Semestre = les 6 derniers, Année =
  les 12.
- **Tableau récapitulatif** des 12 derniers mois (CA, marge), du plus
  récent au plus ancien — indépendant de la période choisie pour le
  graphique.

**Étiquettes de valeur toujours visibles** (Dashboard « Évolution des
ventes » et Trésorerie, jamais seulement au survol) : chaque barre
affiche son montant en permanence, via `<LabelList>` de `recharts`
(`renderBarValueLabel`, police `IBM Plex Mono` comme le reste des
montants de l'app, couleur reprenant celle de la barre — orange pour le
CA, `--emerald` pour la marge). Bascule automatiquement entre la valeur
exacte (`lib/format.js`, `fmt`) et un format compact « k »/« M »
(`fmtCompact`, notation `compact` d'Intl) selon la place réellement
disponible : `shouldCompactLabels` compare la largeur du conteneur —
mesurée en direct par `lib/useElementWidth.js` (`ResizeObserver`, donc
sensible au redimensionnement/à la rotation d'écran, pas seulement à la
largeur au premier rendu) — à la largeur estimée de l'étiquette la plus
longue une fois formatée en entier, en tenant compte du nombre de barres
réellement dessinées (catégories × séries — CA + marge sur Trésorerie
comptent double par rapport au même nombre de catégories sur Dashboard,
qui n'a qu'une seule série). Une valeur à 0 n'affiche aucune étiquette
(semaine/mois sans commande) plutôt que d'encombrer le graphique d'une
rangée de « 0 ».

**Impression / export PDF** (« Imprimer / PDF », `window.print()` — même
mécanisme que le Catalogue et les reçus) : mise en page dédiée pleine page
A4, rendue via un portail directement dans `<body>` (comme
`components/Receipt.js`), qui masque tout le reste de l'app pendant
l'impression (`body:has(.sb-tresorerie-print) .sb-root { display: none }`)
plutôt que de cacher élément par élément. Contient l'en-tête (logo et nom
de la boutique, « Rapport de trésorerie », période sélectionnée — ex.
« Trimestre — Mai à Juillet 2026 »), les totaux cumulés mis en évidence,
le tableau récapitulatif des 12 mois et un pied de page « Propulsé par
Doka ». **Volontairement sans le graphique** : un graphique `recharts`
mesuré pendant qu'il est masqué (`display: none`, cas de ce portail avant
impression) ne se redimensionne pas de façon fiable une fois affiché pour
l'impression (limitation connue de `ResponsiveContainer` avec les media
queries d'impression) — le tableau reste de toute façon l'essentiel pour
un usage comptable.

### Caisse au réel, séparée du chiffre d'affaires

Section en plus dans la Trésorerie (`components/CaisseSection.js`),
visible uniquement si `business.module_achats_actif` est vrai — rien
dans le reste de la page ci-dessus ne change. Elle répond à une question
différente du CA/marge au-dessus : combien d'argent la commerçante a-t-elle
réellement en main, à tout moment, pour racheter du stock ou se payer,
une fois la dîme mise de côté — distinct du CA/marge (figés à la création
de la commande, comptés à `livree`, voir plus haut).

**Trois lignes, jamais stockées en compteur** (`supabase-caisse-migration.sql`,
`caisse_mouvements` : un journal append-only, chaque solde est
l'addition de ses lignes, jamais un cache) :

- **Fonds de roulement** : l'argent destiné à racheter du stock.
- **Marge réelle** : le bénéfice, qui contient la dîme à mettre de côté
  — `marge disponible = marge réelle − dîme à verser`, affichée en plus.
- **Acomptes en attente** : l'argent déjà reçu avant livraison (acompte
  ou commande payée en totalité à l'avance), pas encore réparti entre
  coût et marge.

« Caisse au réel » = somme des trois (la dîme, elle, reste à part : elle
est déjà comprise dans la marge réelle, pas une quatrième ligne).

**Un mouvement ne se modifie ni ne se supprime jamais** (trigger de
verrouillage, même principe que `retours`) : une erreur se corrige par une
écriture inverse. Toute écriture passe par une fonction `security definer`
— aucune policy RLS n'autorise `authenticated` à écrire directement dans
`caisse_mouvements`, seule la lecture l'est.

**Initialisation obligatoire** : tant qu'aucune ligne `caisse_reglages`
n'existe pour la boutique (date de départ, soldes d'ouverture du fonds/de
la marge/de la dîme déjà accumulée, dîme active ou non, son taux), la
section n'affiche qu'un écran d'initialisation (`initialiser_caisse()`).
**Aucune donnée antérieure à cette date n'est rattachée** : un acompte
daté avant la date de départ ne compte pas dans « Acomptes en attente »,
et sa livraison plus tard ne le retire donc pas (`caisse_active()`,
vérifiée par chaque trigger avant d'écrire — sinon la ligne basculerait
dans le négatif en reprenant un montant jamais compté).

**Alimentation automatique**, par des triggers sur les tables déjà
existantes (aucune n'est modifiée) :

- Livraison d'une commande (`commandes.statut -> 'livree'`) : fonds de
  roulement + coût de revient réel des articles livrés (prix d'achat +
  frais annexes, cadeaux compris — leur coût a bien été acheté) ; marge
  réelle + `commandes.marge` (déjà figée) ; acomptes en attente − ce qui
  avait été inscrit au journal pour **cette** commande précisément
  (jamais recalculé depuis `commande_acomptes` en direct, pour ne jamais
  passer au négatif si une partie de ses acomptes est antérieure à la
  date de départ). **Les frais de livraison ne génèrent aucune écriture**
  : ils ne sont déjà comptés ni dans `commandes.ca` ni dans
  `commandes.marge` (voir plus haut, section Acomptes) — les compter ici
  créerait un double compte d'un montant jamais compté comme revenu ou
  coût ailleurs.
- Acompte reçu ou commande payée en totalité à l'avance (Mobile Money
  « Déjà payé » compris) : acomptes en attente +. Remboursé à
  l'annulation : −, uniquement si sa réception avait elle-même été
  inscrite au journal.
- Retour d'articles (`enregistrer_retour()`) : fonds de roulement − coût
  de revient repris, marge réelle − marge reprise (leur somme reste le
  montant remboursé) — seulement si la livraison d'origine avait
  elle-même été suivie par la caisse.
- Apport de fonds / prélèvement personnel (gestes manuels) : fonds de
  roulement + / marge disponible −.

**La dîme** : calculée à la livraison sur la marge réelle de la commande,
nette des retours — `taux × marge`, arrondie au multiple de 5 F
**supérieur** (1 234 F devient 1 235 F), seulement si cette marge est
positive, cumulée dans « Dîme à verser ». Un retour ultérieur recalcule la
dîme de cette commande sur sa marge nette et ajuste le compteur de la
différence (un solde négatif est autorisé : il vient en déduction des
commandes suivantes). « Verser la dîme » enregistre une sortie de la marge
réelle du montant versé (refusé si la marge réelle ne suffit pas) et
réduit le compteur du même montant — jamais prélevée sur le fonds de
roulement. Taux et activation modifiables dans Paramètres (nouvelle
section « Dîme », visible une fois la caisse initialisée) ; la dîme ne
s'applique ni aux apports ni aux prélèvements.

**Sorties pour achats** (`enregistrer_sortie_achat()`, fonction prête pour
le futur module Commandes fournisseurs — pas encore appelée par une
interface dans cette livraison) : prise d'office sur le fonds de
roulement ; un complément explicitement choisi par l'utilisateur peut
venir de la marge disponible, tracé comme un transfert « Marge vers
achats » séparé avant la sortie elle-même. Aucune caisse négative :
refusée avec le montant exact manquant si fonds + complément ne couvrent
pas la dépense, ou si le complément demandé dépasse la marge disponible.

**Journal de caisse** (`/tresorerie/caisse`) : liste paginée à 10,
filtrable par période et par type de mouvement (regroupés de façon
parlante — livraisons, acomptes, retours, dîme, apports, prélèvements,
sorties pour achats, ouverture), avec lien vers la commande d'origine,
aperçu avant impression, export PDF (A4, mêmes classes `.sb-tresorerie-
print-*` que le rapport ci-dessus, aucune ligne coupée) et Excel.

**Double clic sans double écriture** : chaque geste manuel (apport,
prélèvement, versement de dîme, sortie d'achat) fournit sa propre clé
d'idempotence (`crypto.randomUUID()`, générée à l'ouverture du
formulaire) ; un second appel avec la même clé renvoie le mouvement déjà
enregistré sans rien ré-écrire.

## Export Excel

En complément de l'impression PDF, un bouton « Exporter en Excel »
(`lib/exportExcel.js`, basé sur `xlsx` / SheetJS Community Edition) permet
de télécharger un fichier `.xlsx` directement depuis le navigateur, sans
aller-retour serveur, sur quatre modules :

- **Stock / Articles** (`/articles`) : code, nom, catégorie, prix d'achat,
  frais annexes, prix de vente, marge réelle, stock, unité — respecte le
  filtre par catégorie et la recherche actifs à l'écran. À côté, un
  bouton « Imprimer / PDF » (même principe que Trésorerie ci-dessous —
  portail `.sb-stock-print` dans `<body>`, voir « Code article » plus
  bas) couvre les mêmes colonnes essentielles (code, nom, catégorie,
  achat, vente, marge, stock) sur une mise en page A4.
- **Clients** (`/clients`) : nom, téléphone, adresse, e-mail, nombre de
  commandes, total des achats — respecte la recherche et le filtre
  « afficher les désactivés ».
- **Commandes** (`/commandes`) : numéro, date, client, articles (liste
  condensée comme à l'écran), CA, marge réelle, statut — respecte le
  filtre en attente / livrée.
- **Trésorerie** (`/tresorerie`) : le même tableau récapitulatif des 12
  derniers mois (mois, CA, marge) que l'export PDF, à côté du bouton
  « Imprimer / PDF ».

Chaque export respecte exactement le filtre et la recherche actifs à
l'écran, et couvre l'intégralité des résultats correspondants — jamais
seulement la page affichée (voir « Pagination » plus bas). Sur Stock,
Clients et Commandes, désormais paginés, cela veut dire une requête
Supabase dédiée au moment de l'export (mêmes filtres que la liste,
simplement sans `.range()`) plutôt qu'une réutilisation du tableau déjà
chargé à l'écran ; sur Trésorerie (page non paginée), l'export réutilise
directement le tableau déjà affiché. Les montants sont exportés en valeurs
numériques brutes (pas de mise en forme monétaire), pour rester
exploitables dans un tableur. `lib/exportExcel.js` n'utilise que le chemin
d'écriture de `xlsx` (`json_to_sheet` / `writeFile`) sur des données
locales de confiance — les failles connues de la bibliothèque (pollution
de prototype, ReDoS) concernent uniquement l'analyse de fichiers importés
(`XLSX.read`), un chemin que cette app n'utilise jamais.

## Pagination

Stock (`/articles`), Clients (`/clients`) et Commandes (`/commandes`)
chargent leurs listes 10 lignes à la fois (`PAGE_SIZE`,
`lib/constants.js`) plutôt que la totalité d'un coup, via `.range()` côté
Supabase — filtre, recherche et tri sont eux aussi appliqués côté serveur
(`.eq()`/`.ilike()`/`.is()`/`.order()`), pas recalculés côté client sur un
tableau déjà en mémoire. Navigation page précédente / suivante
(`components/Pagination.js`, masquée dès qu'une seule page suffit).

- **Recherche débattue (debounce)** : la frappe met à jour l'input
  immédiatement, mais la requête Supabase n'est déclenchée que 300 ms après
  la dernière touche, pour éviter une requête par caractère tapé.
- **Filtres et pagination restent cohérents** : changer de catégorie, de
  recherche ou de statut ramène automatiquement à la page 1 ; supprimer la
  dernière ligne de la dernière page rabat sur la nouvelle dernière page
  plutôt que d'afficher une page vide.
- **Après une création/modification/suppression**, la page affichée est
  rechargée depuis le serveur (compteur `refreshTick` interne) plutôt que
  corrigée localement — plus simple et plus sûr dès qu'un tri, une
  catégorie ou un statut peuvent faire changer la position d'une ligne.
- **Ce qui reste volontairement non paginé** : les données nécessaires à
  autre chose qu'à l'affichage de la liste elle-même — listes complètes
  pour les menus déroulants (clients/articles/zones dans la modale de
  commande), agrégats globaux qui doivent rester exacts quel que soit le
  nombre de pages (marge totale exposée en stock sur Articles, statistiques
  par client sur Clients, badge « en attente » sur Commandes), et la
  détection de doublon de téléphone sur Clients (doit voir tous les
  clients de la boutique, pas seulement la page affichée). Chacun de ces
  cas utilise une requête Supabase dédiée, indépendante de la pagination de
  la liste principale.

## Unité de mesure

`articles.unite` (`'unite' | 'metre' | 'kilo'`, `'unite'` par défaut) se
choisit dans les formulaires « Nouvel article » / « Modifier l'article » et
s'affiche accolée à toute quantité de cet article dans l'application :
tableau du stock (Articles), historique de réappro, ligne de commande
(Nouvelle commande, Commandes, reçu) et prix au Catalogue (`15 000 FCFA /
Mètre`). Les libellés (« Unité »/« Mètre »/« Kilo » en français, « Unit »/
« Meter »/« Kilo » en anglais) vivent dans `lib/i18n` comme le reste des
textes traduits ; la liste des clés valides est centralisée dans
`UNITES` (`lib/constants.js`). Comme pour `nom`, cette unité n'est pas
recopiée sur `commande_lignes` — elle est retrouvée par jointure sur
`articles` à l'affichage, y compris pour l'historique des commandes déjà
livrées ou annulées. Nécessite la migration
`supabase-articles-unite-migration.sql` (voir Démarrage).

## Devise

`businesses.devise` (`'FCFA' | 'EUR' | 'USD'`, `'FCFA'` par défaut pour tout
nouveau compte) contrôle le formatage de **tous** les montants affichés dans
l'application — Dashboard, Articles, Commandes, Catalogue, Paramètres et
reçus. Choix modifiable dans Paramètres → Devise, sans rechargement.

`lib/format.js` fait la conversion via `Intl.NumberFormat` (code ISO 4217
associé : XOF pour FCFA, EUR, USD). Chaque page importe le formateur brut
sous le nom `fmtBase` et le ré-enveloppe localement :
`const fmt = (n) => fmtBase(n, business?.devise);` — ce qui laisse tous les
appels `fmt(x)` déjà existants inchangés tout en les rendant sensibles à la
devise choisie. Nécessite la migration
`supabase-businesses-devise-migration.sql` (voir Démarrage).

## Taux de change (convertisseur du Prix d'achat)

Sans rapport avec la Devise ci-dessus, qui ne fait que reformater
l'affichage d'un même montant (aucune conversion de valeur) : le prix
d'achat d'un article (`articles.prix_achat`, `reappros.prix_achat`) reste
**toujours en FCFA**, quelle que soit la devise d'affichage choisie — le
libellé du champ l'indique explicitement (« Prix d'achat (FCFA) », jamais
traduit selon `business.devise`). Ce convertisseur aide seulement à
calculer ce montant FCFA à partir d'un achat réellement payé à l'étranger
(import Chine/Europe/USA...), sans passer par un outil externe (calculette,
tableur).

**Réglage par défaut** (Paramètres → Taux de change, entre Devise et
Langue) : `businesses.taux_change_devise` (`'USD' | 'EUR' | 'CNY' | 'GBP'`,
voir `lib/constants.js` → `DEVISES_TAUX_CHANGE`) et
`businesses.taux_change_valeur` (numérique, > 0). Par défaut `'EUR'` /
`655.957` — pas une estimation mais la parité fixe FCFA/EUR (XOF/EUR),
garantie par accord depuis 1948 : le seul défaut numérique qui reste exact
indéfiniment, contrairement à un taux USD qui serait déjà périmé le
lendemain. Migration : `supabase-taux-change-migration.sql` (ajoute les
deux colonnes + leur `GRANT UPDATE`, même piège que tout autre réglage de
`businesses` — voir « Durcissement RLS » plus bas).

**`components/PrixAchatConvertible.js`** : remplace le champ Prix d'achat
brut sur les 3 formulaires qui le saisissent — Nouvel article
(`app/(app)/articles/page.js`), Modifier l'article et Réapprovisionner
(tous deux `app/(app)/articles/[id]/page.js`) — un seul composant
réutilisé plutôt que de dupliquer la logique de conversion trois fois. Un
lien « Convertir depuis une autre devise » sous le champ ouvre un panneau
(montant payé + devise + taux, ce dernier pré-rempli depuis
`business.taux_change_valeur`/`taux_change_devise` mais modifiable pour
cette saisie précise, ex. taux du jour différent) avec un aperçu du
résultat en direct ; « Appliquer » arrondit `montant × taux` à l'entier
FCFA le plus proche et remplit le champ Prix d'achat, qui reste ensuite
modifiable normalement à la main. **Montant et taux saisis pour une
conversion ne sont jamais conservés en base** — seul le résultat FCFA
compte pour les calculs de marge (`prix_vente - prix_achat - frais_annexes`),
donc le panneau n'existe que côté client et se réinitialise (depuis les
valeurs par défaut de la boutique) à chaque ouverture, jamais persistant
d'un article ou d'une session à l'autre.

## Thème de couleur

La couleur d'accent choisie dans Paramètres (`businesses.theme_key`) ne se
limite pas à un détail du graphique du Dashboard : elle pilote trois
variables CSS globales — `--accent`, `--accent-deep`, `--accent-soft`
(définies dans `lib/constants.js`, `THEMES`) — injectées sur
`document.documentElement` par un effet dans `(app)/layout.js`. Elles
cascadent ainsi vers toute l'application (y compris le reçu imprimé, rendu
via un portail directement dans `<body>`) : sidebar, boutons principaux
(`.sb-btn-primary`), éléments actifs de la navigation, badges et accents des
différents modules.

Les couleurs à signification fixe (badges de statut Rupture/Faible/OK,
Confirmée/Annulée/En attente, Actif/Désactivé, et les boutons emerald de
succès) restent volontairement indépendantes du thème — elles portent un
sens (danger/avertissement/succès) qui ne doit pas varier avec la couleur de
marque choisie par le commerçant.

## Mode sombre

Indépendant de la couleur d'accent ci-dessus. Trois réglages
(`businesses.mode_affichage` : `clair` / `sombre` / `auto`, `clair` par
défaut pour tout nouveau compte). `auto` suit `prefers-color-scheme` du
système et se met à jour en direct si l'utilisateur change de réglage
pendant que l'app est ouverte.

**Deux points d'accès, adaptés à chaque taille d'écran** (`components/Sidebar.js`) :
sur ordinateur, la sidebar occupe une largeur fixe et n'a pas la place pour
un sélecteur à trois options sans surcharger l'espace du nom de la
boutique — le réglage complet vit donc uniquement dans Paramètres, juste
en dessous de « Thème de couleur », avec le même style `sb-toggle-group`
que Devise/Langue. Sur mobile, où la sidebar devient une barre horizontale
en haut de l'écran, une icône seule (soleil/lune/moniteur selon le mode
actuel) apparaît juste à côté du bouton menu ☰ — un clic fait défiler
clair → sombre → automatique → clair, sans texte ni menu déroulant à cet
endroit. Les deux boutons partagent la classe `.sb-mobile-actions`
(`display: none` par défaut, visible uniquement sous 860px via la même
media query que le bouton ☰), donc invisible sur desktop où le réglage
complet dans Paramètres suffit.

**Résolution centralisée dans `lib/AuthProvider.js`** plutôt que dans
`(app)/layout.js` (à la différence de la couleur d'accent) : un graphique
Recharts (Dashboard, Trésorerie, Revenus Doka) a besoin de connaître le
mode effectif en JavaScript, pas seulement en CSS, donc `effectiveTheme`
('light' | 'dark') est calculé une fois et exposé par `useAuth()` à toute
l'application. Le calcul est un dérivé pur du rendu (pas de `setState`
dans le corps d'un effect) ; seul le mode `auto` a besoin d'un état
(`systemPrefersDark`, initialisé directement depuis `matchMedia` pendant
le rendu), mis à jour par un effect qui ne fait qu'écouter l'évènement
`change` — jamais d'appel à `setState` synchrone dans son corps. Un
second effect, séparé, pose `data-theme` sur `<html>` à partir
d'`effectiveTheme`.

**`app/globals.css`** définit deux jeux de variables sémantiques —
`:root` (clair, valeurs historiques inchangées) et `:root[data-theme="dark"]`
(fonds/textes recalibrés) : `--ink`, `--paper`, `--card`, `--card-soft`,
`--line`, `--muted`, `--text-faint`, `--emerald`/`--amber`/`--coral` (+
leurs variantes `-bg` pour les badges), `--toggle-bg`/`--toggle-color`. La
couleur d'accent (`--accent`/`--accent-deep`/`--accent-soft`) n'est
volontairement **pas** redéfinie ici : elle reste celle choisie par le
commerçant dans les deux modes, comme demandé. Seule exception :
`--accent-text`, une variable dédiée au texte sur fond neutre (pas un fond
de bouton) — `theme.deep` est calibré pour du texte sur fond blanc, et
tombe sous 3:1 de contraste sur une carte sombre pour cinq des six
couleurs de `THEMES` ; `--accent-text` bascule donc sur `theme.soft` en
mode sombre (déjà posé par la même couleur choisie par le commerçant), qui
reste ≥ 8:1 sur fond sombre pour les six couleurs. Vérifié par calcul de
contraste WCAG sur toutes les paires texte/fond du système de variables
(texte principal ≥ 13:1, textes secondaires ≥ 4.7:1, couleurs de statut
≥ 5.9:1) et par capture d'écran comparative clair/sombre.

Audit complet ré-effectué sur l'ensemble du code (hex/`rgb()`/couleurs
nommées, en JSX comme en CSS) : aucune couleur de texte fixe restante en
dehors des cas volontairement exclus ci-dessous.

**Couvre toute l'application**, pas seulement les nouveaux écrans : les
~120 couleurs jusque-là écrites en dur dans les styles JSX (`color:
"#6E6B68"`, `background: "#fff"`...) ont été remplacées par ces variables
dans les 15 fichiers concernés (toutes les pages de `(app)/`, plus
`ImageUploadField`, `LogoPlatformUpload`, `Pagination`,
`PaiementAbonnement`, `PendingSubscription`), y compris les écrans de
connexion/légaux/abonnement en attente qui partagent le même système de
variables. Les couleurs des graphiques Recharts passées en props JS
(grille, tooltip) suivent aussi ces variables — `fill`/`stroke` en SVG
résolvent `var()` comme n'importe quelle propriété CSS.

**Volontairement laissés en clair, quel que soit le mode d'affichage** :
les mises en page d'impression (Trésorerie, Revenus Doka, Catalogue, reçu)
— personne n'imprime un rapport sur fond noir — et `components/Receipt.js`
dans son ensemble (aperçu à l'écran inclus), traité comme un document
prévu pour l'impression/le partage WhatsApp plutôt que comme un écran de
navigation, donc cohérent quel que soit le thème de l'app.

### Correctif : texte noir sur fond noir dans les champs de saisie

Un deuxième audit a révélé que l'audit ci-dessus (couleurs écrites en dur
en JSX/CSS) ne couvrait pas une autre catégorie de bug : `.sb-input`
(classe commune à tous les `<input>`/`<select>`/`<textarea>` de l'app) ne
définissait aucune propriété `color` — contrairement à un texte normal,
un champ de formulaire n'hérite pas forcément `color` depuis `.sb-root`
selon le moteur de rendu. Le texte y restait donc affiché dans la couleur
par défaut du navigateur (noir), invisible une fois `background: var(--card)`
passé en sombre. Comme `.sb-input` est la classe universelle de tous les
champs de l'app (recherche, formulaires, filtres, menus déroulants,
modales, écrans d'administration, Paramètres...), ce seul oubli expliquait
la quasi-totalité des textes illisibles signalés en mode sombre.

Corrigé dans `app/globals.css` :
- `.sb-input { color: var(--ink); }` — le correctif principal.
- `.sb-input::placeholder { color: var(--muted); }` — un placeholder
  reste un texte lu, pas une décoration (`var(--text-faint)`, utilisé par
  endroits ailleurs dans l'app pour des légendes vraiment secondaires,
  tombe sous 4,5:1 de contraste en mode clair).
- `.sb-input:disabled { color: var(--muted); }` — ex. le champ "Coût de
  revient" en lecture seule de la fiche article.
- `select.sb-input option { background: var(--card); color: var(--ink); }`
  — certains moteurs (Firefox) rendent le menu déroulant ouvert avec ces
  couleurs plutôt qu'avec celles, natives, du système.
- `color-scheme: light` (`:root`) / `color-scheme: dark`
  (`:root[data-theme="dark"]`) — pour que les contrôles natifs
  (case à cocher, ascenseurs des champs numériques, sélecteurs de date)
  suivent eux aussi le mode choisi dans l'app plutôt que la préférence du
  système de l'appareil.

Vérifié par capture d'écran comparative (avant/après, clair/sombre) sur un
panneau de test reprenant les classes `.sb-input`/`.sb-search-select-*`
réelles de l'app.

## Langue

`businesses.langue` (`'fr' | 'en'`, `'fr'` par défaut pour tout nouveau
compte) contrôle la langue de **toute** l'interface d'administration
(Dashboard, Nouvelle commande, Articles, Clients, Commandes, Catalogue,
Paramètres) ainsi que des documents destinés aux clients générés dans la
langue du commerçant : le reçu de confirmation (aperçu, message WhatsApp,
impression PDF) et le catalogue partageable (texte copié/WhatsApp, version
imprimée). Choix modifiable dans Paramètres → Langue, sans rechargement.

Les textes vivent dans un dictionnaire centralisé, `lib/i18n/` :
`fr.js` et `en.js` exportent chacun un objet imbriqué par module
(`dashboard`, `articles`, `commandes`...), et `index.js` expose
`t(langue, "namespace.cle", variables)` — une entrée peut être une chaîne
(avec interpolation `{{var}}`) ou une fonction (pour les pluriels et
phrases dynamiques, ex. `t("dashboard.restant", { n: article.stock })`).
Chaque page suit le même schéma que pour la devise : elle importe `t` sous
le nom `tBase` et le ré-enveloppe localement —
`const t = (key, vars) => tBase(business?.langue, key, vars);` — ce qui
garde le mécanisme cohérent avec le shim `fmt` déjà en place.

Les dates (`toLocaleDateString`) suivent aussi la langue choisie via
`dateLocale(langue)` dans `lib/format.js` (`fr-FR` / `en-US`) ; le format
des montants reste piloté par la devise, indépendamment de la langue.

Ajouter une langue supplémentaire plus tard consiste à créer un nouveau
fichier `lib/i18n/<code>.js` avec les mêmes clés, l'enregistrer dans
`DICTS` (`lib/i18n/index.js`) et l'ajouter au sélecteur de Paramètres.
Nécessite la migration `supabase-businesses-langue-migration.sql` (voir
Démarrage).

## Vouvoiement et formulations neutres, sans marqueur de genre

Toute l'interface visible (libellés, boutons, messages d'erreur et de
confirmation, aides sous les champs, notifications, visite guidée,
e-mails, messages WhatsApp générés, pages légales et site vitrine) est au
vouvoiement, sans aucune exception de tutoiement résiduelle — y compris
les impératifs sans pronom explicite (« Clique » → « Cliquez », « Tape »
→ « Tapez »...), repérés par relecture complète plutôt que par un simple
remplacement de « tu »/« ton »/« ta »/« tes », qui aurait laissé passer
ces formes-là. Les trois seuls marqueurs de genre explicites du code
(« Es-tu sûr**(e)** », « enregistré**(e)** », « récompensé**(e)** » dans
`lib/roadmap.js`) ont été neutralisés en même temps (forme masculine
seule, déjà la convention par défaut ailleurs dans l'app — ex.
`subtitleCount` toujours « article**s** référencé**s** », jamais de
variante féminine).

Le français en `lib/i18n/fr.js` évite par ailleurs tout marqueur de genre
pour désigner un rôle générique (le client, le commerçant) — jamais
« cliente », « commerçante » ou un accord féminin implicite, y compris
dans les messages générés automatiquement (WhatsApp, `Receipt.js`) et sur
le site vitrine (`components/LandingPage.js`, `lib/roadmap.js`).
`lib/i18n/en.js` n'était pas concerné (l'anglais n'a ni tutoiement/
vouvoiement ni ce genre d'accord) — seules ses clés internes contiennent
encore le mot « cliente » (ex. `clienteLabel`), jamais affiché,
volontairement laissées telles quelles pour ne pas renommer inutilement
des identifiants partagés avec `fr.js` (voir plus bas, ce ne sont que des
noms de clé) ; il en va de même côté `fr.js` (`colCliente`,
`clienteLabel`...) — les valeurs affichées disent déjà « Client » partout,
rien à changer là non plus.

Volontairement laissés tels quels, car jamais montrés à un utilisateur :
le commentaire de code de `components/ModuleMockup.js` et `components/
PlanGrid.js` qui emploie encore « cliente » pour nommer une variable dans
une phrase de commentaire, et la note éditoriale au tutoiement dans
`doka-mentions-legales.md` (« Note pour toi : tant que l'entreprise n'est
pas immatriculée... ») — un blockquote Markdown, explicitement filtré par
`components/LegalDocument.js` (`blockquote: () => null`) et donc jamais
rendu sur la page `/mentions-legales` elle-même.

**Deux exceptions délibérées, jamais neutralisées** : `components/LandingPage.js`
attribue « Fondatrice de Doka » à Nancy Koné dans la section « Notre
histoire » — un fait biographique sur une personne réelle et nommée, pas
une formulation générique à neutraliser (l'écrire au masculin
la décrirait incorrectement). Deux des trois photos du carrousel héros
(`HERO_CAROUSEL_IMAGES`) ont un texte alternatif « Commerçante
consultant... » : ce sont de vraies photos de personnes réelles
différentes (pas une illustration générique), le texte alternatif décrit
donc fidèlement ce que chaque photo montre réellement — le neutraliser
rendrait la description fausse pour l'accessibilité plutôt que neutre.

## Catalogue

Le bouton « Imprimer / PDF » imprime exactement ce qui est affiché à
l'écran : la grille d'articles (`.sb-catalogue-grid`) est déjà filtrée par
`filtreCategorie` avant d'être rendue, pour l'écran comme pour
l'impression — seuls certains éléments propres à l'écran (boutons,
filtres, titre « Catalogue » + son sous-titre, voir plus bas) sont
masqués à l'impression (classe `.sb-no-print`), jamais les données.
Filtrer sur une catégorie puis imprimer ne produit donc que les articles
de cette catégorie.

Quand un filtre de catégorie est actif, son nom s'ajoute au titre du
document imprimé/PDF (`document.title`, mis à jour juste avant
`window.print()` et restauré à la fermeture de l'aperçu via l'événement
`afterprint`) ainsi qu'au sous-titre du bandeau affiché sur la page —
utile pour distinguer plusieurs PDF imprimés séparément par catégorie
(ex. « Catalogue — Chez Aïcha Beauté — Mèches »).

**Impression fiable quel que soit l'appareil : format de page fixé
explicitement + contenu ancré en unités physiques absolues.** Signalé en
pratique : le PDF du catalogue ne s'affichait pas correctement depuis un
téléphone, contrairement à l'ordinateur, malgré la grille de 6 fiches/page
déjà en place. Deux garde-fous, tous deux déjà utilisés ailleurs dans
l'app pour les mêmes raisons (reçu, rapport de trésorerie, revenus — voir
plus bas), manquaient pour le catalogue :

1. **`@page { size: A4; margin: 16mm; }`** fixé explicitement (répété au
   début du bloc `@media print` du catalogue, en plus de la même règle
   déjà présente près du reçu — `@page` est un at-rule global, la
   répétition est sans risque tant que les valeurs concordent). Sans
   cette règle, chaque navigateur/OS choisit son propre format de page
   par défaut à l'impression (souvent Letter plutôt qu'A4 selon la
   locale) — une différence de format à elle seule suffit à expliquer une
   mise en page différente entre deux appareils.
2. **`.sb-main` ancré à `max-width: 178mm` (210mm - 2×16mm de marge
   `@page`), `margin: 0 auto`**, plutôt que de laisser sa largeur fluide
   hériter de celle de la fenêtre qui déclenche l'impression. Sans cet
   ancrage, un navigateur/pipeline d'impression mobile qui ignore `@page`
   (limitation connue et documentée de certains moteurs mobiles,
   indépendante de cette app — déjà le sujet du commentaire sur
   `max-width: 100vw` juste au-dessus dans le code) dimensionnerait
   `.sb-main` sur la largeur de l'écran du téléphone plutôt que sur la
   largeur imprimable réelle d'une page A4. Comme la grille du catalogue
   (`.sb-catalogue-page-group`, 3 colonnes en `1fr`, `gap: 16px`) est
   proportionnée à la largeur de son conteneur, toute la mise en page
   (largeur des fiches, nombre de fiches qui tiennent par page) en
   dépendrait indirectement sans cet ancrage — désynchronisant
   l'impression mobile de l'impression ordinateur. `1fr` et les `px` fixes
   (gap, hauteurs de fiche) restent inchangés : une fois le conteneur
   ancré en mm, ils deviennent indirectement, eux aussi, indépendants de
   la fenêtre du navigateur.

Vérifié avec Playwright `page.pdf({ preferCSSPageSize: true })` (sans
cette option, Playwright ignore `@page` et impose son propre format par
défaut — Letter — ce qui aurait invalidé la vérification de ce correctif
précis) sous deux configurations Chromium différentes : un viewport
« ordinateur » (1280×800, user agent desktop) et un viewport « téléphone »
(390×844, ratio d'écran 3, tactile, user agent Mobile Safari/iPhone — seul
le viewport/UA change, le moteur de rendu Chromium reste le même dans ce
bac à sable, qui ne dispose pas d'un binaire WebKit/Safari réel ; limite
de l'environnement de test à noter, la même mise en page CSS reste
appliquée par n'importe quel moteur qui respecte les standards). Les deux
PDF obtenus sont en A4 réel (594,96 × 841,92 pts), 3 pages identiques
(bannière + 6 fiches / 6 fiches / 5 fiches), taille de fichier identique
au octet près. Testé aussi le cas volontairement pire (`page.pdf()` sans
`preferCSSPageSize`, simulant un moteur qui ignore `@page`) sous les deux
mêmes viewports : le format de page retombe alors sur Letter par défaut
des deux côtés, mais le contenu du catalogue reste ancré à 178mm et
centré, identique entre les deux, au lieu de s'étirer différemment selon
la largeur de l'écran d'origine.

**Page 1 jamais vide : le titre écran « Catalogue » + son compteur
d'articles sont masqués à l'impression.** Bug constaté en pratique sur un
vrai catalogue (PDF fourni par une utilisatrice) : la page 1 du PDF
n'affichait que le bandeau boutique, tous les articles commençant
seulement page 2 — la page 1 restait donc quasiment vide malgré une large
marge mesurée en test. Cause : le `<h1>Catalogue</h1>` + son sous-titre
(« 17 articles disponibles à partager ») au-dessus du bandeau n'étaient
jamais masqués à l'impression (contrairement aux boutons/filtres juste à
côté, déjà en `.sb-no-print`) — cette hauteur en plus, propre à l'écran,
suffisait à repousser le premier groupe de 6 fiches hors des limites de
la page 1. Comme `.sb-catalogue-page-group` est un bloc atomique
(`break-inside: avoid`, voir plus bas) qui bascule entièrement sur la
page suivante dès qu'il ne tient plus en entier, tout le premier groupe
disparaissait de la page 1 d'un coup plutôt que de simplement en occuper
un peu moins — d'où une page 1 presque blanche plutôt qu'un débordement
progressif. Les tests précédant ce correctif ne reproduisaient pas ce
titre écran (une omission dans le montage de test, pas dans le code
réel), ce qui a laissé le bug invisible malgré une marge confortable
mesurée par ailleurs. Corrigé en masquant ce titre + sous-titre à
l'impression (`.sb-no-print`, `app/(app)/catalogue/page.js`) : redondant
avec le bandeau `.sb-catalogue-banner` juste en dessous, qui affiche déjà
le nom de la boutique et la tagline « Catalogue des produits disponibles
» — un en-tête imprimé suffisant à lui seul. Solution volontairement
générique plutôt que calée sur un nombre d'articles précis : elle
récupère de la hauteur pour n'importe quel catalogue, court ou long, sans
dépendre du contenu réel des fiches. Vérifié en reconstituant la
structure exacte de la page réelle (titre + sous-titre + boutons +
filtres + bandeau + grille, pas seulement bandeau + grille comme dans les
tests précédents) avec les 17 articles du catalogue qui posait
problème : page 1 affiche désormais le bandeau **et** les 6 premières
fiches, page 2 les 6 suivantes, page 3 les 5 dernières — 3 pages au lieu
de 4, plus aucune page vide.

**Fiches produit jamais coupées entre deux pages — grille fixe de 6
fiches par page, saut de page forcé** : deux tentatives précédentes
(`break-inside: avoid` sur `.sb-catalogue-card`, d'abord en `display:
grid`, puis en `display: flex` avec des largeurs explicites) laissaient
malgré tout des fiches coupées en pratique — `break-inside: avoid` posé
directement sur un enfant d'une grille/d'un flex n'est pas respecté de
façon fiable par le moteur de pagination à l'impression de Chromium
(limitation connue de ce moteur), quelle que soit la disposition utilisée
pour arranger ces enfants. Plutôt que de continuer à laisser Chromium
décider où couper, `app/(app)/catalogue/page.js` répartit maintenant les
articles filtrés en groupes fixes de 6 (`chunk(filtres,
ARTICLES_PAR_PAGE_IMPRESSION)`, une fiche = un groupe = une page à
l'impression) et rend chaque groupe dans un wrapper dédié
(`.sb-catalogue-page-group`) entre la grille et les fiches :

```
.sb-catalogue-grid > .sb-catalogue-page-group (× N groupes de 6) > .sb-catalogue-card (× 6)
```

Le point clé, différent des deux tentatives précédentes : `break-inside:
avoid` n'est plus posé sur les fiches (les enfants du groupe), mais sur
le **groupe lui-même** (`app/globals.css`, `@media print`). Un
`.sb-catalogue-page-group` est certes `display: grid` en interne (3
colonnes × 2 lignes, `.sb-catalogue-grid` passant lui-même en `display:
block` à l'impression pour ne plus être une grille), mais vu depuis son
parent, c'est un bloc normal du flux — exactement le cas où `break-inside:
avoid` fonctionne de façon fiable dans Chromium (même principe que
`.sb-receipt-print-table tr`, voir plus haut : la limitation ne touche
que les ENFANTS d'un display: grid/flex, jamais un conteneur qui l'est
lui-même vu de l'extérieur). Si un groupe de 6 ne tient pas en entier sur
la page courante, il bascule intégralement sur la suivante — jamais une
fiche coupée en plein milieu. En plus de cette protection, chaque groupe
porte `break-after: page` (sauf le dernier, `break-after: auto` via
`:last-child`, pour ne jamais ajouter une page vide en trop après le
dernier groupe partiel) : le saut de page est ainsi **forcé** après
chaque groupe de 6 plutôt que laissé à l'appréciation du moteur
d'impression, garantissant une page = 6 fiches maximum, toujours au même
endroit, indépendamment du nombre total d'articles.

**Hauteur de fiche fixe et prévisible à l'impression — nom tronqué au
milieu sur 3 lignes maximum.** Une première version laissait le nom
d'article libre de retourner à la ligne à l'impression, misant
uniquement sur l'atomicité du groupe (ci-dessus) pour éviter les
coupures. Ça ne suffisait pas dans les faits : plusieurs noms longs réunis
dans un même groupe de 6 pouvaient rendre le groupe entier plus haut
qu'une page A4 complète — et dans ce cas, `break-inside: avoid` ne peut
plus rien faire (un bloc plus haut qu'une page entière ne bascule vers
aucune page où il tiendrait), Chromium le fragmentait quand même. Corrigé
en bornant la hauteur de chaque fiche plutôt qu'en espérant qu'elle
tienne : `.sb-catalogue-nom` est limité à **3 lignes** à l'impression
(hauteur fixe `52px` ≈ 3 × 13px × line-height 1.3, `overflow: hidden`),
le nom étant pré-tronqué **au milieu** par `tronquerMilieuNom()`
(`app/(app)/catalogue/page.js`) avant d'être rendu, seulement s'il dépasse
même ces 3 lignes. La fin du nom — presque toujours la couleur/variante de
l'article dans ce contexte (ex. « Blond », « Noir », « ( Marron / Noir )
») — reste donc entièrement visible même pour les noms qui dépassent : «
Perruque Lace Front Deep Wave Lisse Naturelle Densite 180 Pourcent
Longueur 24 Pouces Cheveux Humains Bresiliens Vierges Blond Miel » devient
« Perruque Lace Front… Miel », jamais tronqué en fin de texte
(`text-overflow: ellipsis` classique) qui masquerait l'information la
plus utile en fin de nom. Le nom complet reste inchangé en base de données
(`articles.nom`) et intégralement affiché à l'écran (aucune troncature
côté navigateur) — deux rendus distincts coexistent dans le DOM
(`.sb-catalogue-nom-screen` / `.sb-catalogue-nom-print`), un seul visible
à la fois selon `@media print` (`app/globals.css`).

**La "queue" préservée est un groupe entre parenthèses en toute fin de
nom s'il y en a un, pas juste le dernier mot séparé par un espace.** Un
simple découpage sur les espaces cassait dès que la parenthèse fermante
était elle-même précédée d'un espace (style « ( Marron / Noir ) », par
opposition à « (Marron) » sans espaces internes) — un vrai cas rencontré
en pratique sur un second export du même catalogue : le dernier "mot" au
sens strict devenait alors `)` tout seul, et la couleur réelle
(« Marron / Noir ») disparaissait derrière les points de suspension,
recréant exactement le problème que la troncature au milieu cherche à
éviter — pire encore pour une variante multi-couleurs, l'info la plus
utile pour la distinguer d'une autre fiche presque identique. Traiter tout
le groupe `(...)` final comme un seul bloc insécable (regex
`/\(([^()]*)\)\s*$/`) corrige aussi un second symptôme visible sur ce même
export : une coupure tombant juste après le « ( » ouvrant produisait un
fragment illisible comme « DOMINICAN CURL… (… Hair) » — avec ce
découpage, le début du nom s'arrête toujours avant la parenthèse plutôt
que de la traverser.

**`LONGUEUR_NOM_IMPRESSION` abaissé de 78 à 52 caractères, après un bug
constaté avec un vrai catalogue.** Un nombre de caractères ne prédit
qu'approximativement le nombre de lignes réellement occupé après retour
à la ligne : un nom de produit dense en mots courts et en majuscules (ex.
« Outre Melted Hairline Kinky Soft Edges Glueless HD Lace Front Wig »)
remplit moins bien chaque ligne qu'un nom au phrasé plus fluide, et peut
déborder sur une 4e ligne même sous le seuil de caractères. Avec un seuil
à 78 (calé sur un nom de test à la structure plus favorable), ce
débordement produisait un bug visible en pratique sur un vrai catalogue
fourni par une utilisatrice : le nom se coupait en plein milieu d'un mot,
**sans aucun point de suspension visible**, perdant entièrement la
couleur que la troncature au milieu cherche justement à préserver. Deux
correctifs combinés : le seuil est abaissé à 52 (marge de sécurité large
pour ce type de nom dense), et `.sb-catalogue-nom-print` porte en plus
`-webkit-line-clamp: 3` (avec `display: -webkit-box` et
`-webkit-box-orient: vertical`) comme filet de sécurité — si le texte
déjà pré-tronqué par `tronquerMilieuNom()` dépasse malgré tout 3 lignes,
le navigateur le coupe proprement à la 3e ligne avec ses propres points
de suspension (calcul natif basé sur le rendu réel, jamais une
estimation) plutôt que de couper un caractère en plein milieu sans aucun
indicateur. `word-break: break-word` complète ce filet pour l'unique cas
pathologique restant — un nom sans le moindre espace exploitable (mot
unique anormalement long) — qui déborderait sinon de la largeur de la
fiche plutôt que de sa hauteur ; `break-word` ne casse un mot que quand
il ne peut vraiment pas tenir sur sa propre ligne (contrairement à
`break-all`, testé puis écarté : il cassait aussi des mots normaux qui
auraient tenu sur la ligne suivante, dégradant inutilement des noms sans
problème).

Chaque fiche a désormais une hauteur fixe et prévisible (miniature carrée
+ jusqu'à 3 lignes de nom + 1 ligne de prix) : un groupe de 6 tient
toujours dans la hauteur imprimable d'une page A4 (297mm - 2×16mm de
marge `@page`), y compris sur la première page où la bannière boutique
réduit l'espace disponible. Vérifié en générant plusieurs vrais PDF via
Playwright `page.pdf()` (pas seulement un aperçu écran, qui ne montre ni
la pagination ni le rendu réel de la troncature) avec les 17 noms exacts
reconstitués à partir des deux exports PDF du catalogue réel qui posaient
problème (« Outre Melted Hairline Kinky Soft Edges Glueless HD Lace
Front Wig - KIMORA (Marron) », « Outre Quick Weave Half Wig - NEESHA
H301 ( Marron / Noir ) », « Sensationnel Curls Kinks Glueless HD 13×6
Lace Front Wig - 13×6 KINKY BLONDE (Or) »...) : chaque nom tronqué
proprement sur 2-3 lignes avec des points de suspension visibles, la
couleur/variante finale toujours entièrement préservée (y compris les
variantes multi-couleurs entre parenthèses), plus de coupure en plein mot
ni de fragment de parenthèse illisible ; puis un cas pathologique
volontaire (nom composé d'un unique « mot » de 90+ caractères sans aucun
espace) → la fiche reste dans ses bornes grâce à `word-break: break-word`
au lieu de déborder de sa largeur ; dans tous les cas, page 1 = bannière
+ 6 fiches, page 2 = 6 fiches, page 3 = 5 fiches restantes sans page vide
en trop, aucune fiche coupée entre deux pages ; à l'écran, les mêmes noms
restent affichés en entier, non tronqués, sur autant de lignes que
nécessaire.

## Espace Administration

`businesses.is_admin` (`boolean`, `false` par défaut) donne accès à
`/admin`, une page listant tous les commerçants inscrits (nom, e-mail,
statut d'abonnement, date d'expiration) — jamais attribué automatiquement
à l'inscription. L'entrée « Administration » n'apparaît dans la sidebar
que si `business.is_admin` est vrai (`components/Sidebar.js`) ; la page
elle-même redirige tout compte non-admin vers `/dashboard`
(`app/(app)/admin/page.js`).

**Portée volontairement limitée aux données d'abonnement.** L'espace
Administration ne donne accès qu'aux informations nécessaires à la gestion
des abonnements (nom de la boutique, e-mail, statut, date d'expiration,
droits admin, justificatifs de paiement) — jamais au contenu métier d'un
commerçant (clients, articles/stock, commandes, CA, marge). Cette
restriction est appliquée en base, pas seulement dans l'interface : la
policy RLS qui donnait auparavant à un admin un accès complet (`for all`,
donc à toutes les colonnes) à la table `businesses` a été retirée par
`supabase-admin-scope-abonnement-migration.sql`, remplacée par trois
fonctions `security definer` (`admin_list_businesses`,
`admin_mark_subscription_paid`, `admin_set_is_admin`) qui ne
lisent/écrivent que les colonnes listées ci-dessus, et qui vérifient
elles-mêmes `is_admin_user()` avant d'agir. Un compte non-admin qui
interrogerait directement `businesses` (requête REST, SQL...) ne voit
toujours que sa propre boutique ; un compte admin n'a lui-même aucun
chemin pour lire ou modifier une colonne hors de ce périmètre, y compris
via une requête directe — les autres tables (`clients`, `articles`,
`commandes`, `reappros`...) n'ont jamais eu de policy admin et restent
strictement scopées à leur propriétaire.

Les lignes dont l'abonnement (`actif` ou `essai`) expire dans les 7 jours
à venir sont mises en évidence (fond ambre, badge « Expire bientôt ») et
triées en premier — sauf la propre ligne de l'admin connecté, qui n'
affiche jamais sa date d'expiration ni ce badge (son accès est permanent,
voir plus bas). Une ligne entièrement cliquable (`.sb-row-clickable`, même
principe que Commandes/Articles/Clients) ouvre une page de détail dédiée
(`app/(app)/admin/commercants/[id]/page.js`) plutôt que d'entasser des
boutons d'action sur chaque ligne de la liste — celle-ci se limite donc
aux colonnes Boutique/E-mail/Statut/Expiration.

**Paiements en attente** : accès **permanent**, pas seulement un badge de
comptage conditionnel — un bouton (`.sb-paiements-attente-btn`) juste sous
le titre de l'espace Administration, toujours visible, affichant le nombre
en attente dans un badge (`.sb-btn-count-badge`) uniquement quand il y en a
au moins un. Il mène à une page dédiée
(`app/(app)/admin/paiements/page.js`) où chaque ligne (Boutique / Formule /
Montant / Date de soumission, avec « depuis N jour(s) » à côté de la date)
mène, elle aussi, à la page de détail correspondante. Triée par
`created_at` croissant : **les paiements les plus anciens en premier**,
pour qu'aucun ne reste oublié en bas d'une longue liste.

La page de détail affiche le justificatif en attente (le cas échéant),
avec sa formule et sa date d'envoi juste au-dessus — l'image, cliquable,
s'agrandit dans une visionneuse plein écran (`.sb-modal-overlay`, clic
n'importe où pour refermer) pour vérifier un montant ou une référence pas
toujours lisibles en aperçu. Deux boutons dédiés à la vérification,
nettement plus grands et mieux espacés que les actions secondaires
ci-dessous (`.sb-verification-actions`/`.sb-btn-verification`), juste sous
la photo :

- **Valider** (« Marquer comme payé » quand il n'y a pas de justificatif
  en attente — même bouton, `marquerPaye()`, seul le libellé change selon
  le contexte ; masqué sur les lignes déjà admin, dont l'abonnement n'a
  pas d'effet sur l'accès) : `subscription_status → 'actif'`, le pendant
  manuel de ce que fera le webhook CinetPay plus tard, via
  `admin_mark_subscription_paid`
  (`supabase-validation-paiement-installation-migration.sql`).
  `subscription_expires_at` est calculée **côté serveur**, jamais transmise
  par le client : prolonge depuis l'échéance existante si elle n'est pas
  encore passée (un commerçant qui paie en avance ne perd jamais les jours
  déjà payés), repart d'aujourd'hui sinon, puis + 1 mois dans les deux cas
  — cette règle est ainsi garantie identique à chaque validation, quel que
  soit l'appelant (avant, elle était calculée en JS et transmise en
  paramètre, sans aucune vérification côté serveur). Si un justificatif
  est en attente pour ce commerçant, la fonction le fait aussi passer à
  `reussi` dans la **même opération atomique** (avant : un second appel
  séparé côté client, avec un risque réel d'incohérence si celui-ci
  échouait après le premier — compte déjà actif mais justificatif resté
  `en_attente` indéfiniment) ; si ce justificatif incluait les frais
  d'installation de la formule Clé en main, `businesses.frais_installation_payes`
  passe aussi à `true` dans la foulée — voir « Frais d'installation (formule
  Clé en main) » plus bas. Insère aussi, depuis
  `supabase-confirmation-paiement-migration.sql`, une notification 🔔
  `paiement_valide` pour le commerçant (voir « Centre de notifications »
  plus bas) — la nouvelle date d'expiration y est capturée dans la même
  opération, garantissant qu'elle correspond exactement à ce qui vient
  d'être écrit.
- **Rejeter** (visible seulement s'il y a un justificatif en attente)
  ouvre une modale demandant une raison, affichée au commerçant — voir
  « Paiement manuel vérifié » plus bas. Fait aussi repasser
  `subscription_status` à un état bloqué (`admin_reject_payment`) : `actif
  → expire`, `essai → en_attente_paiement`, inchangé s'il était déjà
  bloqué **ou** si l'accès reste valide (renouvellement anticipé rejeté
  avant l'échéance réelle — voir le point 10 de « Fonctionnement du compte
  / abonnement » plus haut, qui notifie alors le commerçant via le centre
  de notifications plutôt que de couper son accès).
- **Donner/Retirer les droits admin** (`admin_set_is_admin`) : toujours
  actif, y compris sur sa propre ligne.

La page de détail réutilise `admin_list_businesses()` (filtrée côté client
sur l'identifiant de la fiche) plutôt qu'une nouvelle fonction SQL dédiée
— même périmètre de colonnes (plus `plan` depuis
`supabase-admin-liste-paiements-migration.sql`, nécessaire pour afficher
la formule).

**Compte admin = accès permanent à l'application.** `subscription_status`
et `subscription_expires_at` n'ont aucun effet sur un compte
`is_admin = true` : `verifierExpirationAbonnement`
(`lib/AuthProvider.js`) ne bascule jamais son statut, et la condition de
blocage dans `app/(app)/layout.js` ignore son statut — donc aussi bien à
la connexion qu'à toute revérification pendant la navigation. La sidebar
n'affiche d'ailleurs jamais de badge d'abonnement (essai/expiration) pour
un compte admin.

**Paiement Wave et logo Doka** : la configuration globale de la
plateforme (QR code/numéro/prix Wave, logo Doka et ses icônes PWA) vit
entièrement ici, dans deux cartes dédiées en haut de la page — jamais dans
les Paramètres d'un commerçant, qui n'y ont ni accès visuel ni, pour le
Wave, de policy RLS le permettant (`parametres_globaux` reste modifiable
uniquement par un administrateur).

`businesses.email` (dupliqué depuis `auth.users`, schéma protégé non
accessible depuis le client) est renseigné à l'inscription
(`lib/AuthProvider.js`) et rétroactivement pour les comptes déjà existants
par la migration elle-même.

Nécessite `supabase-businesses-admin-migration.sql` (voir Démarrage), qui
attribue aussi les droits admin au compte `koua.nancy@gmail.com` — si ce
compte ne s'est pas encore inscrit au moment où tu exécutes la migration,
relance-la après sa première connexion — puis
`supabase-admin-scope-abonnement-migration.sql` pour restreindre l'accès
aux seules données d'abonnement.

## Revenus Doka

Section dédiée en haut de l'espace Administration (`app/(app)/admin/page.js`)
pour suivre ce que rapporte réellement la plateforme — distincte de la
Trésorerie que voit chaque commerçant, qui ne concerne que sa propre
activité. Alimentée uniquement par les paiements d'abonnement validés
(`paiements_abonnement.statut = 'reussi'`), jamais par le CA/la marge des
boutiques.

- **Indicateurs clés** : revenu total encaissé (somme de tous les
  paiements réussis), revenu du mois en cours, nombre de boutiques à
  l'abonnement `actif`, nombre de comptes en `essai` — ces deux derniers
  recalculés depuis la même liste de boutiques (`admin_list_businesses`)
  que le tableau des commerçants plus bas.
- **Graphique d'évolution** : revenu mensuel encaissé, avec un sélecteur
  Mois / Trimestre / Semestre / Année (« Mois » détaille par semaine, les
  trois autres par mois glissants) — même principe que le sélecteur de
  Trésorerie avant l'ajout de l'option « Semaine » propre à Trésorerie
  (voir « Rapport hebdomadaire (annonce vers Trésorerie) » plus bas),
  jamais reprise ici : ce graphique montre un revenu plateforme mensuel,
  pas un CA/marge par boutique qu'une notification hebdomadaire aurait
  besoin d'ouvrir directement sur la semaine en cours.
- **Tableau détaillé** : tous les paiements validés (boutique, montant,
  date de validation), triable en cliquant l'en-tête « Date de validation »
  — le plus récent en premier par défaut. Un bouton « Supprimer » par
  ligne (avec confirmation) retire un paiement — utile pour nettoyer les
  paiements fictifs créés en phase de test ; la policy admin existante
  (`for all`, `is_admin_user()`) couvre déjà `DELETE`, aucune migration
  supplémentaire nécessaire.
- **Export PDF et Excel** : mêmes mécanismes que partout ailleurs dans
  l'app — impression via `window.print()` et une mise en page dédiée
  (`.sb-revenus-print`, portail dans `<body>`, comme la Trésorerie), et
  `.xlsx` via `lib/exportExcel.js` — respectant tous deux l'ordre de tri
  actuellement affiché à l'écran.

**Date de validation, distincte de la date d'envoi du justificatif.**
`paiements_abonnement.created_at` correspond à l'envoi du justificatif par
le commerçant, pas à sa validation par l'administratrice — d'où la
nouvelle colonne `valide_at`, renseignée au moment où un paiement passe à
`reussi` (`supabase-revenus-admin-migration.sql`, qui rétro-remplit aussi
`valide_at = created_at` pour les paiements déjà validés avant cette
migration) — désormais posée par `admin_mark_subscription_paid` elle-même
(`supabase-validation-paiement-installation-migration.sql`), plus par un
update séparé côté client (voir « Espace Administration » plus haut).
Aucune policy RLS supplémentaire n'est nécessaire : la policy admin
existante sur `paiements_abonnement` (`for all`, `is_admin_user()`) couvre
déjà cette colonne.

## Paiement manuel vérifié

En attendant le webhook CinetPay, l'abonnement se paie via Wave puis se
vérifie à la main : le commerçant paie et envoie une preuve, l'admin
contrôle et débloque. Toute la logique vit dans
`components/PaiementAbonnement.js`, un composant partagé monté à deux
endroits :

**Police** : `.sb-pending-screen` (écrans de blocage ci-dessous) est en
dehors du shell applicatif (`.sb-root`, qui définit `font-family: "Inter"`)
— sans sa propre déclaration, tout son texte (montant, QR, boutons non
stylés) retombait sur la police par défaut du navigateur au lieu d'Inter,
contrairement au reste de l'app. Corrigé en ajoutant `font-family: "Inter",
sans-serif` directement sur `.sb-pending-screen`, même principe que
`.sb-auth-screen` (page de connexion).

- **`PremierPaiement.js`/`Reabonnement.js`** (écrans de blocage, via
  `FormuleEtPaiement.js` — voir « Formule (plan) » plus haut) : seuls
  endroits accessibles à un compte dont l'accès est bloqué (voir le point 8
  de « Fonctionnement du compte / abonnement » plus haut — statut, ou
  dernier paiement en attente ou rejeté), donc c'est là que doit vivre le
  flux complet pour un compte bloqué. Absent pour un compte `suspendu`
  (`CompteSuspendu.js` — une suspension n'est pas forcément liée à un
  impayé). Titre/texte remplacés par l'un de deux messages dédiés
  (`paiementEnAttente.title`/`.text` ou `paiementRejete.title`/`.text`,
  prop `paiementBlocage` transmise depuis `app/(app)/layout.js`, dérivée de
  `paiementInfo.statut` — state `paiementInfo` de `AuthProvider`, voir le
  point 8 de « Fonctionnement du compte / abonnement » plus haut ; le nom
  de la prop reste `paiementBlocage` par simplicité, seul le state source a
  été renommé) quand le blocage vient du dernier paiement plutôt que d'un
  premier paiement ou d'une expiration classique — jamais pour un
  renouvellement anticipé pendant que l'accès est déjà valide (point 10),
  qui n'atteint d'ailleurs jamais ces deux écrans puisque l'accès n'y est
  alors pas bloqué. Un nouvel envoi de justificatif
  (`PaiementAbonnement.js`) fait retomber ce dernier paiement à
  `en_attente` et appelle lui-même `refreshBusiness()` : le message
  bascule aussitôt sur « en cours de vérification » (toujours bloqué, mais
  avec le message adapté), sans attendre une navigation. Un seul
  bouton de confirmation dans tout le parcours, sur les deux écrans :
  celui d'envoi du justificatif, dans FormuleEtPaiement/PaiementAbonnement
  — pas de bouton « J'ai payé, vérifier mon statut » séparé, qui faisait
  doublon (même sens que « Envoyer pour vérification ») et n'avait de
  toute façon pas sa place tant qu'aucune formule n'est choisie (étape
  liste des formules). `refreshBusiness()` est de toute façon déjà rappelé
  à chaque navigation (`app/(app)/layout.js`), donc retirer ce bouton ne
  retire aucune capacité de rafraîchissement — voir le point 8 de
  « Fonctionnement du compte / abonnement » plus haut.
- **Carte « Abonnement » de `parametres/page.js`** : pour un renouvellement
  anticipé pendant que le compte est encore `actif` ou en `essai` (page
  seulement accessible dans ce cas, donc jamais en double avec l'écran de
  blocage), ou via « Changer ma formule » →
  `parametres/formule/page.js`.

**Ce que montre le composant** : le prix — via le prop `plan` (formule en
cours de choix, montant tiré de `PLAN_PRICES`) ou, à défaut,
`parametres_globaux.abonnement_prix` (renouvellement générique), formaté
selon la devise de la boutique comme partout ailleurs —, le QR Wave
(`parametres_globaux.wave_qr_url`) ou à défaut le numéro Wave
(`wave_telephone`) si le QR n'est pas encore renseigné, un champ d'upload
(`ImageUploadField`, même mécanisme que les photos d'articles ou le logo)
et l'historique des paiements envoyés par cette boutique
(`paiements_abonnement`, triés du plus récent au plus ancien). Le paiement
le plus récent détermine la bannière affichée en haut : « en attente de
vérification » (message exact demandé : « Merci ! Votre paiement est en
cours de vérification, l'activation peut prendre jusqu'à 1 heure. ») s'il
est `en_attente`, la raison du rejet s'il est `echoue`, rien s'il est
`reussi` ou s'il n'y a encore aucun envoi.

**Frais d'installation (formule Clé en main)** : `PLAN_PRICES.cle_en_main`
(`lib/constants.js`) porte, en plus du prix mensuel, un frais
d'installation ponctuel (15 000 FCFA) — dû une seule fois par compte,
jamais deux fois, quel que soit le nombre de changements de formule
ultérieurs (`businesses.frais_installation_payes`, colonne posée par
`supabase-validation-paiement-installation-migration.sql`, jamais écrite
directement par le client — voir point 9 de « Fonctionnement du compte /
abonnement » : une colonne ajoutée après coup n'est, par défaut, dans
aucune liste de colonnes regrantées à `authenticated`). Tant que ces frais
restent dus (`installationRestante = montantInstallation > 0 &&
!business.frais_installation_payes`) :

- si l'abonnement en cours **n'est pas encore expiré**
  (`accesDejaValide()`, lib/paiements.js — même notion que pour le point 10
  ci-dessus) au moment de l'envoi, seuls les frais d'installation sont
  facturés (le mois en cours reste déjà couvert par ailleurs) — l'écran
  affiche alors `paiement.montantAPayerInstallationSeule` plutôt que le
  libellé habituel ;
- sinon (abonnement déjà expiré, ou tout premier paiement jamais fait), le
  mois et les frais d'installation sont facturés ensemble, comme avant.

Une fois les frais d'installation déjà payés (`frais_installation_payes =
true`), seul le montant mensuel est facturé à chaque renouvellement
suivant, qu'il soit anticipé ou non — plus jamais les frais d'installation.
Ce booléen `installation_incluse` est posé sur la ligne
`paiements_abonnement` elle-même à l'envoi (même modèle de confiance que
la colonne `montant`, déjà fournie par le client et vérifiée visuellement
par l'administratrice avant validation — aucune restriction de grant
supplémentaire nécessaire), puis lu par `admin_mark_subscription_paid` au
moment de la validation pour, le cas échéant, faire passer
`frais_installation_payes` à `true` (voir « Espace Administration » plus
haut). Les formules Autonome et Premium (aucun frais d'installation dans
`PLAN_PRICES`) ne sont pas concernées : leur facturation reste inchangée.

**Validation explicite avant envoi** : l'upload de la photo
(`ImageUploadField.onChange`) ne fait plus qu'enregistrer l'URL en
brouillon local (`justificatifDraft`) — un bouton « Envoyer pour
vérification » distinct déclenche l'insertion en base et la notification
admin (`envoyerJustificatif`). Évite qu'une simple sélection de fichier
parte en vérification avant que le commerçant ait pu se relire ou changer
d'avis. `ImageUploadField` est remonté (prop `key`) après un envoi réussi
pour repartir d'une zone vide. Le bouton reste affiché même sans photo
chargée (plutôt que d'être absent tant que `justificatifDraft` est vide) :
un clic sans justificatif affiche un message d'erreur dédié
(`paiement.justificatifRequis`) au lieu de ne rien faire silencieusement.
Ce message d'erreur, ainsi que celui d'un échec d'envoi
(`paiement.submitError`), vit dans un state séparé (`erreurMsg`, badge
corail) du message de succès (`uploadMsg`, badge vert) — avant, les deux
partageaient le même badge vert, ce qui affichait une erreur d'envoi avec
un style de succès.

**À l'envoi d'un justificatif** (bouton « Envoyer pour vérification », une
fois la photo déjà dans Storage) : une ligne est insérée dans
`paiements_abonnement` avec `statut = 'en_attente'`, `montant` = prix
courant au moment de l'envoi (figé, comme les prix sur `commande_lignes`).
Cette insertion déclenche elle-même, côté base, la notification par
e-mail à l'administratrice — voir « Notification e-mail : déclenchement
serveur » plus bas pour le détail (et pourquoi ce n'est **plus** un appel
fait depuis le navigateur du commerçant).

**Sécurité RLS** : la policy d'origine sur `paiements_abonnement`
(`for all`, propriétaire de la boutique) permettait à un commerçant de
faire passer lui-même son paiement à `reussi` sans jamais payer. La
migration la remplace par deux policies restreintes au commerçant
(lecture de ses propres lignes ; insertion limitée à
`statut = 'en_attente'`) plus une policy admin complète
(`is_admin_user()`, même fonction que pour `businesses`) — seul un
administrateur peut faire passer un paiement à `reussi` ou `echoue`.

**Réglages globaux** : `parametres_globaux` est une table à une seule
ligne (créée par la migration), lisible publiquement (QR/numéro/prix n'ont
rien de confidentiel — voir aussi « Logo Doka » ci-dessous pour
pourquoi la lecture est publique et pas seulement réservée aux comptes
connectés) mais modifiable uniquement par un administrateur, depuis une
carte dédiée dans Paramètres (visible si `business.is_admin`) réutilisant
`ImageUploadField` pour le QR exactement comme le logo de la boutique.

Nécessite `supabase-paiements-manuels-migration.sql` (voir Démarrage), à
exécuter après `supabase-businesses-admin-migration.sql`.

## Notifications push (Web Push)

**Historique** : la notification admin de nouveau justificatif est
passée par deux mécanismes e-mail successifs (`/api/notify-admin-payment`
côté navigateur, puis `/api/alerte-paiement` côté serveur via `pg_net`),
sans jamais pouvoir être fiabilisée malgré plusieurs correctifs
(renommage de route, déclenchement serveur, diagnostic du jeton
partagé) — abandonnée au profit d'une vraie notification **push**,
envoyée directement sur le téléphone/ordinateur de l'administratrice,
réservée aux comptes admin. La route e-mail et son appel `pg_net` ont été
entièrement retirés (voir Démarrage,
`supabase-push-notifications-migration.sql`) ; `RESEND_API_KEY` reste
utilisée ailleurs, pour le rappel d'expiration (voir « Centre de
notifications » plus bas), inchangé.

**Architecture**, même schéma que l'ancien mécanisme e-mail, adapté au
push :

1. Le commerçant envoie un justificatif → `notifier_admins_nouveau_justificatif()`
   (trigger SQL sur `paiements_abonnement`, inchangé pour la notification
   🔔 en base) appelle désormais `app/api/push-admin-paiement` via
   `pg_net.http_post`, protégée par `PUSH_ADMIN_SECRET` (même mécanisme
   que `CRON_SECRET`).
2. La route lit `push_subscriptions` (avec `SUPABASE_SERVICE_ROLE_KEY`,
   RLS contourné volontairement, comme pour le rappel d'expiration) filtré
   sur les boutiques `is_admin = true`, et envoie une vraie notification
   push à chacune via `web-push` (npm), signée avec les clés VAPID
   (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY`). Un abonnement
   qui répond `404`/`410` (navigateur désinstallé, permission révoquée...)
   est supprimé automatiquement de `push_subscriptions` — jamais réessayé
   ensuite.
3. Le service worker (`public/sw.js`, minimal — uniquement l'écoute
   `push`/`notificationclick`, pas de cache offline) affiche la
   notification et ramène au clic sur `/admin/commercants/<business_id>`
   (la fiche du paiement concerné, `business_id` inclus dans le payload
   depuis `supabase-admin-liste-paiements-migration.sql`) plutôt que sur
   `/admin` en général — l'administratrice n'a alors plus jamais à
   chercher où aller après avoir reçu l'alerte.

**Abonnement** (Paramètres, carte unique « Notification push », visible
pour tous les comptes — admin ou commerçant classique, voir plus bas) : le
bouton « Activer les notifications sur cet appareil » (`lib/push.js`,
`activerNotificationsPush()`) demande la permission navigateur, enregistre
le service worker, s'abonne auprès du service de push du navigateur
(`PushManager.subscribe`) puis enregistre l'abonnement
(`push_subscriptions`, table dédiée — `endpoint` unique, `p256dh`/`auth`
= les clés de chiffrement du navigateur pour ce couple utilisateur/appareil).
Un même compte peut avoir plusieurs appareils abonnés (téléphone +
ordinateur) : chaque `endpoint` est une ligne séparée.

**Un seul mécanisme d'activation, un contenu différent selon le rôle** :
la carte « Notification push » et son bouton sont strictement identiques
pour un compte admin et un commerçant classique — mais ce que ce canal
transporte diffère. Un commerçant classique y reçoit ses notifications
habituelles (ex. abonnement bientôt expiré) et le rapport hebdomadaire
(voir « Rapport hebdomadaire (annonce vers Trésorerie) » plus bas) ; un compte admin y
reçoit ses notifications propres (nouveau paiement à vérifier, ce
mécanisme-ci) — jamais les notifications d'un commerçant classique
(abonnement expiré...), un compte admin n'ayant pas d'abonnement.
**Indicateur d'état** : un badge à côté du bouton (coche verte « Activé
sur cet appareil » / pastille grise « Non activé sur cet appareil »,
`parametres.pushStatutActif`/`pushStatutInactif`) montre immédiatement si
CET appareil précis est abonné, sans attendre un clic —
`verifierAbonnementPushActif()` (`lib/push.js`) interroge directement
`registration.pushManager.getSubscription()` du navigateur, jamais
`push_subscriptions` côté serveur (si un abonnement navigateur existe
encore, c'est qu'il a bien été enregistré en base au moment de
l'activation).

**Sécurité** : la policy RLS de `push_subscriptions` scope chaque ligne à
son propriétaire (`business_id in (select id from businesses where
owner_id = auth.uid())`) — initialement restreinte aux comptes
`is_admin = true` (activation réservée à l'administratrice, pour les
alertes de paiement uniquement), assouplie à toute boutique par
`supabase-rapport-hebdo-migration.sql` quand le rapport hebdomadaire a
introduit un deuxième cas d'usage côté commerçant classique — toujours
strictement scopée à sa propre boutique, jamais un accès croisé entre
comptes. La route `app/api/push-admin-paiement` filtre elle-même
explicitement sur `is_admin = true` côté serveur (défense en profondeur) :
seules les notifications de paiement à vérifier passent par cette route,
jamais le rapport hebdomadaire d'un commerçant classique (envoyé
directement par `app/api/cron/rapport-hebdo`, voir plus bas).

**Autres évènements poussés au commerçant** (au-delà du rapport
hebdomadaire, voir « Rapport hebdomadaire (annonce vers Trésorerie) » plus bas) — les deux
notifications habituelles citées plus haut, désormais réellement
poussées, pas seulement déposées dans le centre de notifications :

- **Abonnement bientôt expiré** : `app/api/cron/expiration-reminders`
  (même route, déjà déclenchée une fois par jour par Vercel Cron) envoie
  désormais aussi une vraie notification push, en plus de l'e-mail
  Resend existant, à chaque boutique retournée par
  `generer_notifications_expiration()` — même déduplication que l'e-mail
  (une seule fois par échéance, jamais à chaque exécution quotidienne
  tant que l'abonnement reste dans la fenêtre des 3 jours). Aucune
  migration SQL nécessaire : la fonction RPC ne change pas, seule la
  route Node lit en plus `push_subscriptions` pour chaque boutique
  concernée.
- **Paiement validé** : `admin_mark_subscription_paid()`
  (`supabase-confirmation-paiement-migration.sql`) insère déjà la
  notification 🔔 "paiement_valide" en base, de façon synchrone, au
  moment où l'administratrice clique « Marquer comme payé »
  (`app/(app)/admin/commercants/[id]/page.js`, `marquerPaye()`). Une
  nouvelle route, `app/api/admin/push-paiement-valide`, est appelée
  juste après par ce même client pour ajouter la vraie notification push
  par-dessus — **en best effort** : un échec ici (ex. VAPID absentes,
  aucun appareil abonné) n'annule jamais la validation du paiement,
  déjà faite par la RPC précédente, et n'affiche aucune erreur à
  l'administratrice. Authentification par jeton (`Authorization: Bearer
  <access_token de l'admin>` + vérification `is_admin_user()`), pas par
  secret partagé — même schéma que `app/api/admin/supprimer-commercant` :
  l'appelant est toujours un navigateur admin déjà authentifié, jamais
  une tâche planifiée ni un trigger Postgres, donc pas besoin du
  mécanisme `PUSH_ADMIN_SECRET`/Vault/`pg_net` utilisé par
  `app/api/push-admin-paiement` ci-dessus. Aucune migration SQL
  nécessaire non plus ici.

**⚠️ Étapes manuelles requises, dans l'ordre :**

1. Exécuter `supabase-push-notifications-migration.sql` puis
   `supabase-confirmation-paiement-migration.sql` dans l'éditeur SQL
   Supabase (voir Démarrage pour les prérequis).
2. Générer une paire de clés VAPID (`npx web-push generate-vapid-keys`,
   ou toute autre méthode équivalente — une seule paire pour toute
   l'application, à générer une fois) et les renseigner comme variables
   d'environnement Vercel :
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (clé publique)
   - `VAPID_PRIVATE_KEY` (clé privée, jamais exposée au client)
3. Choisir une chaîne aléatoire longue pour `PUSH_ADMIN_SECRET` (Vercel)
   et créer le secret Vault correspondant, **rigoureusement identique** :
   `select vault.create_secret('<la-meme-chaine>', 'push_admin_secret');`
   (pour corriger une valeur déjà créée, utiliser `vault.update_secret`
   plutôt que de rejouer `create_secret` — voir la remarque équivalente
   ci-dessous pour l'URL).
4. Secret Vault `push_admin_url`, avec l'URL complète de la route sur le
   domaine de production réel :
   `select vault.create_secret('https://<ton-domaine>/api/push-admin-paiement', 'push_admin_url');`
5. `SUPABASE_SERVICE_ROLE_KEY` (Vercel) — normalement déjà configurée
   pour le rappel d'expiration planifié ; sinon voir « Centre de
   notifications » plus bas.
6. **Redéployer le projet sur Vercel** après toute modification de
   variables d'environnement — elles ne sont chargées que par les
   fonctions déployées après le changement.

Sans ces étapes, le justificatif s'enregistre normalement et la
notification dans le centre de notifications (badge cloche) continue de
fonctionner — seule la notification push reste ignorée.

**Test, une fois déployé** :

1. Se connecter avec un compte admin, aller dans Paramètres, cliquer
   « Activer les notifications sur cet appareil » et accepter la
   permission demandée par le navigateur.
2. Vérifier qu'une ligne apparaît dans `push_subscriptions` (éditeur de
   table Supabase) pour ce compte.
3. Depuis un autre compte (ou un navigateur en navigation privée),
   envoyer un justificatif de paiement.
4. Une notification push doit apparaître sur l'appareil où l'étape 1 a
   été faite, dans les quelques secondes — même si l'onglet Doka est
   fermé (c'est tout l'intérêt du service worker). Le clic dessus doit
   ouvrir/ramener directement sur la fiche de la boutique concernée
   (`/admin/commercants/<id>`, photo du justificatif + boutons Valider/
   Rejeter déjà visibles), jamais sur le tableau de bord général.
5. En cas d'échec, consulter les logs de fonction Vercel pour
   `/api/push-admin-paiement` — mêmes principes de diagnostic que
   documentés précédemment pour l'e-mail (jeton attendu vs reçu, etc., si
   le problème est un `401`).

## Fond animé des écrans d'entrée

Connexion/inscription, premier paiement, réabonnement, compte suspendu et
changement de formule partagent la même identité visuelle : un fond animé
façon lampe à lave, aux couleurs de la marque Doka, derrière une carte à
fond opaque — jamais l'inverse.

**Les bulles flottantes** (`components/FloatingBlobs.js`, monté une fois
par écran juste après `.sb-auth-screen`/`.sb-pending-screen`/
`.sb-formule-screen` ; styles dans `app/globals.css`, sélecteurs
`.sb-blob-field`/`.sb-blob-1` à `-6`) : six formes (`filter: blur(6px)`,
un contour net plutôt qu'un dégradé délavé) aux couleurs **fixes** de la
marque — trois orangées, trois grises, en `radial-gradient` excentré (pas
un simple aplat) pour un reflet façon cire éclairée, plutôt qu'un disque
plat — indépendantes de `--accent` (la couleur de thème
personnalisée par le commerçant, voir « Mode sombre » plus bas) : ces
écrans précèdent ou entourent le compte, l'identité doit rester celle de
Doka, jamais celle, potentiellement bleue ou verte, choisie par tel ou tel
commerçant. Rendues en DOM réel plutôt qu'en pseudo-éléments `::before`/
`::after` — un pseudo-élément est limité à deux par écran, insuffisant
pour un mouvement vraiment désynchronisé. Chaque bulle a son propre cycle
(18 à 30s, `ease-in-out infinite alternate` — l'aller-retour de
`alternate` correspond bien à la métaphore : la bulle « monte » puis «
redescend », comme la cire d'une vraie lampe à lave — `animation-delay`
négatif et distinct pour démarrer déjà déphasée plutôt que les six
ensemble à l'écran 0) et anime, à chaque étape du keyframe, trois
propriétés ensemble : `border-radius` (percentages très asymétriques,
jusqu'à 70/30) pour un contour qui passe de goutte à galet à ovale plutôt
que de rester un cercle qui grossit ; `scale(x, y)` à deux valeurs
distinctes (jamais un zoom uniforme) pour un étirement/aplatissement façon
cire qui s'allonge en montant puis s'écrase en changeant de direction ; et
une légère `rotate()` pour achever l'impression organique. Seuls
`transform` et `border-radius` (plus `opacity`) animent — jamais une
propriété qui déclenche un reflow — pour rester fluide sur mobile sans
recourir à du JavaScript.

Toujours en `z-index: 0`, dans un conteneur `overflow: hidden` (le champ de
bulles lui-même, en plus de l'écran englobant) pour éviter tout scroll
parasite malgré une amplitude de déplacement volontairement large ; la
carte (`.sb-auth-card`/`.sb-pending-card`/`.sb-formule-inner`) est
explicitement passée en `z-index: 1` au-dessus, avec son propre fond
opaque — le texte et les boutons ne bougent jamais, seul l'arrière-plan
est concerné. `@media (prefers-reduced-motion: reduce)`
coupe l'animation pour les comptes qui la désactivent au niveau système.
Comme `.sb-auth-screen`/`.sb-pending-screen` sont déjà utilisées par
`CompteSuspendu.js`, ce fond s'applique aussi à cet écran par la même
occasion (pas de classe séparée à dupliquer pour un cinquième écran de
blocage).

**Le logo Doka** (`components/PlatformLogo.js`, monté en haut de chaque
écran, net et jamais animé — contrairement au fond derrière lui) lit
`parametres_globaux.logo_url` (lecture publique, aucune session requise à
ce stade) : le même logo déjà uploadable depuis Administration (voir
`components/LogoPlatformUpload.js`, aucune nouvelle étape manuelle) est
donc réutilisé tel quel sur les cinq écrans, avec un repli textuel («
Doka », `.sb-auth-brand`) tant qu'aucun logo n'a encore été uploadé.

**« Changer ma formule »** (`app/(app)/parametres/formule/page.js`,
`.sb-formule-screen`) passe en plein écran (`position: fixed; inset: 0`),
sidebar masquée — même sensation d'écran d'entrée à part entière que les
quatre autres, plutôt que de rester dans le contenu de `.sb-main`. La
sidebar reste techniquement montée derrière (même route, même garde
d'authentification que le reste de `app/(app)/layout.js`, aucune
restructuration du shell), simplement recouverte par cet écran tant qu'il
est affiché. `z-index: 70`, au même niveau que `.sb-modal-overlay` — au-
dessus du menu mobile coulissant (`.sb-nav`, `z-index: 60` sous 860px).
`overflow-y: auto` (pas `hidden` comme les quatre autres écrans) : le
contenu (grille des 3 formules, détail, paiement) peut dépasser la
hauteur de l'écran sur les petits écrans. `.sb-formule-inner` (max-width
860px, centré) évite que ce contenu ne s'étire sur toute la largeur d'un
grand écran, faute de la contrainte de largeur qu'apportait auparavant la
sidebar.

**Badge de confiance** (`.sb-trust-badge`, `components/PaiementAbonnement.js`
— cadenas/bouclier `ShieldCheck` + « Paiement sécurisé ») : affiché une
seule fois au montage du composant (fondu + léger mouvement vers le haut,
`animation: ... both` sans `infinite`, donc pas de répétition), uniquement
sur les écrans de paiement — jamais sur connexion/inscription, où un badge
de paiement n'aurait pas de sens. Comme `PaiementAbonnement.js` est
partagé par les trois écrans de paiement (premier paiement, réabonnement,
changement de formule) et par la carte « Abonnement » de Paramètres
(renouvellement anticipé), le badge apparaît aussi là par cohérence.

## Site vitrine public

`/` (`app/page.js`, `components/LandingPage.js`) est un vrai site vitrine
public, accessible sans connexion — plus de redirection automatique vers
`/login` pour un visiteur non connecté (seul un compte déjà connecté qui
atterrit sur `/` est renvoyé vers `/dashboard`, la page vitrine s'affiche
donc immédiatement pour tout le monde, sans attendre la résolution de la
session).

**Fond sombre permanent, propre à cette page** — pas le mode sombre de
l'app (réservé aux comptes connectés qui le choisissent). Les mêmes
valeurs déjà définies pour `:root[data-theme="dark"]` (`app/globals.css`)
sont simplement redéclarées sur `.sb-landing` : tout ce qui est déjà
construit avec ces variables sémantiques (`.sb-btn`, `.sb-card`,
`.sb-badge`, `.sb-plan-card` via `PlanGrid.js`...) en hérite
automatiquement, sans qu'aucun de ces composants n'ait eu besoin d'être
modifié. `--accent`/`--accent-deep`/`--accent-soft` restent les couleurs
de marque fixes (jamais la couleur de thème personnalisée d'un
commerçant, comme pour les bulles) ; `--accent-text` bascule sur
`--accent-soft`, plus lisible en texte sur fond sombre que `--accent-deep`
(calibré pour du texte sur fond blanc).

**Bulles flottantes sur toute la page**, pas seulement le héros — même
composant que les écrans d'entrée (`components/FloatingBlobs.js`, voir
« Fond animé des écrans d'entrée »), avec deux props : `count` (2 ou 6,
défaut 6) réduit le nombre de bulles pour les sections secondaires —
plus léger que le héros sans répéter la même densité partout sur une
seule page — et `subtle` applique une opacité globale réduite
(`.sb-blob-field-subtle`) pour ne jamais gêner la lecture, contrairement
au héros où les bulles sont seules derrière un titre court. Histoire,
paragraphe « pourquoi Doka te convient », modules, chiffres clés et
tarifs utilisent chacun `<FloatingBlobs count={2} subtle />`.

**En-tête** : logo/nom Doka en haut à gauche (`components/PlatformLogo.js`
— police et couleur de marque, jamais animé), trois liens en haut à
droite — **Accueil** (`/`), **Se connecter** (`/login`), **S'inscrire**
(`/login#signup`, voir plus bas).

**Héros, en deux colonnes** (une colonne sous 860px) : à gauche, « Découvrez
Doka » puis « Votre ERP pensé pour les entrepreneurs d'aujourd'hui. » —
chaque ligne apparaît avec sa propre animation d'entrée au chargement
(`@keyframes sb-landing-hero-line-in`, translateY + fondu, délais en
cascade — jamais `components/Reveal.js`/`IntersectionObserver`, inutile
pour du contenu déjà visible sans défilement) ; le mot « Doka » a en plus
sa propre animation d'entrée imbriquée (`sb-landing-doka-pop`, léger effet
de zoom) suivie d'un halo continu (`sb-landing-doka-glow`, `text-shadow`
en boucle infinie une fois l'entrée terminée) pour qu'il reste visiblement
« vivant » quel que soit le moment où on regarde la page, pas seulement
pendant la fraction de seconde de son entrée. Un seul bouton d'action («
Commencer l'essai gratuit ») — « Se connecter » n'apparaît que dans la
barre de navigation, jamais en double dans le héros. À droite,
`components/DeviceComposition.js` : une composition ordinateur +
téléphone (cadres construits en CSS) affichant chacun une maquette de
module (`components/ModuleMockup.js`, réutilisée telle quelle) — ou une
vraie capture d'écran dès qu'elle est fournie, voir « Remplacer les
maquettes par de vraies captures d'écran » ci-dessous.
`prefers-reduced-motion` coupe toutes ces animations d'entrée et le halo
continu — le contenu reste affiché, juste sans mouvement.

**Notre histoire** : texte fourni tel quel par l'équipe Doka, jamais
reformulé, signé sur deux lignes (`.sb-landing-histoire-signature`) —
« Nancy Koné » puis « Fondatrice de Doka ».

**Pourquoi Doka pour votre commerce** : court paragraphe (pas une liste de
cartes, texte fourni tel quel, sans tiret) expliquant pourquoi Doka
correspond à ce type de commerçant — simplicité, prix accessible, données
qui restent les siennes.

**6 modules** (Dashboard, Nouvelle commande, Stock, Clients, Commandes,
Trésorerie — Catalogue volontairement laissé de côté pour un site plus
resserré) — chacun avec une petite maquette visuelle de l'écran réel
(`components/ModuleMockup.js`, construite en CSS pur mais calquée sur la
vraie structure de chaque page plutôt que des formes génériques : trois
tuiles KPI + graphique pour le Dashboard (`app/(app)/dashboard/page.js`),
même stepper que « Nouvelle commande » (`app/(app)/nouvelle/page.js`),
lignes de tableau avec vignette photo + badge de stock OK/Faible/Rupture
pour Stock (`app/(app)/articles/page.js`, mêmes couleurs que
`common.badgeOk`/`badgeFaible`/`badgeRupture`), vrai tableau — jamais une
liste d'avatars, qui n'existe nulle part dans l'app — pour Clients
(`app/(app)/clients/page.js`), tableau N°/Client/CA/Statut pour Commandes
(`app/(app)/commandes/page.js`), grille de fiches produit pour Catalogue
(`app/(app)/catalogue/page.js`), courbe d'évolution + deux totaux pour
Trésorerie) et une description — reprise telle quelle quand elle existait
déjà dans `lib/i18n/fr.js` (`dashboard.subtitle`, `nouvelle.subtitle`,
`tresorerie.subtitle`), sinon rédigée à partir des fonctionnalités
réelles plutôt qu'inventée (ex. seuil d'alerte de stock, fiche client).
Chaque maquette affiche aussi de vrais libellés/valeurs d'exemple
illustratifs (noms, montants, statuts « OK »/« Faible »/« Rupture », «
Livrée »/« En cours »...) plutôt que de simples barres grises vides, pour
ressembler à un aperçu réel plutôt qu'à un squelette abstrait — jamais de
vraies données d'une boutique.

**Chiffres clés** animés (`components/Counter.js` — compte de 0 à la
valeur finale via `requestAnimationFrame` dès l'entrée dans le viewport,
jamais avant) : 7 jours d'essai gratuit, 3 formules, 100% des données
isolées par boutique — les trois valeurs réelles déjà utilisées ailleurs
sur la page, jamais des statistiques inventées (pas de nombre de clients
ou de volumes fictifs).

**Ce qu'en disent les commerçants** : aucun vrai client à ce jour, donc
aucun faux témoignage inventé pour combler l'espace. Trois cartes
volontairement estompées (bordure en pointillés, lignes de texte grisées,
`opacity: 0.6`) suggèrent l'emplacement réservé, avec un message explicite
en dessous — « Les premiers retours de nos commerçants arriveront
bientôt ici. » — plutôt qu'un silence qui laisserait croire à un oubli.

**Tarifs** : réutilise directement `components/PlanGrid.js` (mêmes 3
formules, mêmes prix exacts, même liste d'avantages que partout ailleurs
dans l'app) plutôt que d'en recréer une version dédiée — seul `onChoose`
change : redirige vers `/login#signup` au lieu de changer de formule pour
une boutique déjà existante. Le détail de la formule Clé en main (frais
d'installation) reste uniquement dans sa propre carte — pas de note
répétée en dessous des trois cartes.

**« Doka grandit avec vous » (teaser feuille de route)** : section
compacte entre les avis et les tarifs, entièrement cliquable
(`<Link href="/feuille-de-route">` enveloppant toute la carte, pas
seulement un bouton interne) — icône fusée sur fond dégradé orange
(`linear-gradient(135deg, var(--accent), var(--accent-deep))`, même
dégradé que `.sb-btn-primary`) avec un léger flottement continu
(`@keyframes sb-roadmap-float`), élévation + bordure accentuée au survol
(même technique que `.sb-landing-card:hover`), flèche qui glisse vers la
droite au survol. Mène vers `app/feuille-de-route/page.js`.

**Page dédiée `/feuille-de-route`** : réutilise l'ossature du site
vitrine (`components/LandingNav.js`/`components/LandingFooter.js` —
extraits de `LandingPage.js` pour être partagés sans dupliquer ce
balisage, voir la carte des fichiers plus bas) et le même fond sombre
`.sb-landing`. En haut, un schéma des 4 phases reliées par des flèches
(`ArrowRight`, tournées à 90° en colonne sous 700px) ; en dessous, une
capsule détaillée par phase — bloc icône (flottement continu, comme le
teaser) + numéro (répété en grand filigrane derrière l'icône, pour
occuper l'espace même sur une phase à peu de fonctionnalités) + nom à
gauche, liste de fonctionnalités à droite, chacune avec une icône, un
nom, une description et une puce de statut (`CheckCircle2`, grisée tant
que `disponible: false`, verte dès que passée à `true` dans
`ROADMAP_PHASES`, désormais dans `lib/roadmap.js` — voir plus bas).
Couleur distincte par phase — reprise des couleurs
déjà posées sur `.sb-landing` (`--accent`/`--muted`/`--amber`/`--coral`,
`app/globals.css`) plutôt qu'une nouvelle palette, posée en variables
CSS inline (`--phase-color`/`--phase-bg`) sur chaque capsule et sur
chaque nœud du schéma — `--emerald` volontairement écarté pour la
Phase 1 (deux retours successifs sur cette couleur, qui se confondait
avec le vert des coches « disponible ») au profit de `--accent`,
l'orange de marque, seule teinte de l'identité Doka encore libre.
Chaque capsule apparaît au défilement via `components/Reveal.js`,
comme le reste du site vitrine. Contenu des 4 phases :

- **Phase 1 — Vos fondamentaux** (`disponible: true` sur toute la
  phase, seule à afficher des coches vertes) : suivi de stock en temps
  réel (réel vs
  théorique), marge réelle automatique (frais annexes inclus), commandes
  avec livraison et paiement intégrés (zones, Mobile Money, confirmation
  WhatsApp), catalogue partageable, trésorerie avec export,
  personnalisation complète (logo/couleurs/devise/langue), notifications
  en temps réel, données strictement confidentielles (isolation par
  boutique) — un résumé des fonctionnalités déjà livrées dans l'app,
  jamais une nouvelle description inventée.
- **Phase 2 — Mieux piloter** (`disponible: true` pour historique client
  enrichi, statistiques des produits les plus vendus et rapport
  hebdomadaire enrichi — livrées, voir les sections dédiées plus haut ;
  `disponible: false` encore pour comparaison du chiffre d'affaires au
  mois dernier et export comptable consolidé) : historique client
  enrichi, statistiques des produits les plus vendus, comparaison du
  chiffre d'affaires au mois dernier, rapport hebdomadaire enrichi
  (notification push), export comptable consolidé.
- **Phase 3 — Grandir en équipe** (`disponible: false` partout) :
  paiement partiel par acompte, plusieurs utilisateurs à droits limités,
  suivi des fournisseurs et des achats, diversification des moyens de
  paiement pour les abonnements.
- **Phase 4 — Se structurer** (`disponible: false` partout) : programme
  de parrainage, facturation, gestion multi-boutique, fidélisation des
  clients, Marketplace Doka (catalogues de tous les commerçants
  centralisés dans un espace commun), module prestation de services
  (vente de services — installation, coiffure, retouches, etc. — pas
  seulement des produits physiques en stock).

**Statut piloté depuis `lib/roadmap.js`, pas depuis le texte de la page**
: `ROADMAP_PHASES` (icônes, noms, descriptions, `disponible`) vivait à
l'origine directement dans `app/feuille-de-route/page.js` ; extrait dans
ce fichier séparé pour que faire passer une fonctionnalité de « pas
encore disponible » à « disponible » (coche grise → verte sur la page
publique, automatiquement, sans autre changement) se fasse en un seul
endroit central, sans retoucher le texte de la page vitrine elle-même à
chaque livraison. `app/feuille-de-route/page.js` ne fait plus
qu'importer `{ ROADMAP_PHASES }` et l'afficher.

**Pied de page complet** : liens `/cgu`, `/confidentialite`,
`/mentions-legales`, `contact@doka.ci` (même adresse que
`app/(app)/aide/page.js`), et `components/FooterSupport.js` — mention du
support (WhatsApp + e-mail), avec les **mêmes canaux réels** que la page
Aide (lecture publique de `parametres_globaux.support_telephone`, lien
WhatsApp affiché seulement si un numéro est configuré), pas une simple
mention décorative.

**Révélation au défilement** (`components/Reveal.js`) : chaque section
sous le pli (histoire, paragraphe, modules, chiffres clés, tarifs)
apparaît avec un fondu + léger mouvement vers le haut la première fois
qu'elle entre dans le viewport (`IntersectionObserver`, natif, aucune
dépendance ; se déclenche une seule fois, jamais de réapparition en
remontant). `prefers-reduced-motion` coupe la transition — le contenu
reste affiché, juste sans animation. Les cartes module ont en plus une
légère élévation au survol (`.sb-landing-card:hover` —
`transform`/`box-shadow`/`border-color`, jamais les cartes tarifs qui
gardent leur propre style `.sb-plan-card` inchangé).

**`/login#signup`** : `app/login/page.js` lit `window.location.hash` une
fois au montage (dans un `useEffect`, jamais dans l'initialiseur de
`useState` — lire le hash dès l'initialiseur produirait un rendu client
initial différent du HTML serveur, un vrai mismatch d'hydratation, pas
juste un avertissement cosmétique) pour ouvrir directement l'onglet «
Créer un compte » plutôt que de forcer un clic supplémentaire depuis la
page vitrine.

**Responsive** : mêmes classes de grille que le reste de l'app
(`.sb-landing-grid`, `repeat(3, 1fr)` → une colonne sous 860px, identique
à `.sb-plan-grid`) — un seul point de rupture, cohérent avec toutes les
autres grilles de l'application plutôt que d'en introduire un nouveau. La
composition d'appareils du héros passe en colonne unique (téléphone sous
l'ordinateur, plus de chevauchement) au même point de rupture.

**Défilement continu, sans démarcation entre sections** : toute la page
partage le même fond (`.sb-landing { background: var(--paper); }`), aucune
section n'a de fond/bordure propre (la barre de navigation fait
volontairement exception : c'est un élément de chrome persistant, pas une
section de contenu). Chaque section garde son propre champ de bulles
flottantes (`components/FloatingBlobs.js`), mais celui-ci n'est plus
strictement découpé au bord de sa section : `.sb-landing-hero` et
`.sb-landing-blobby-section` repassent en `overflow: visible` (au lieu du
`overflow: hidden` par défaut, hérité de la règle commune avec les écrans
d'entrée) pour laisser une bulle déborder naturellement d'une section sur
la suivante — seule sa propre forme organique + son flou restent ses
bords, jamais une coupe droite au changement de section. Le seul point de
découpe horizontal de toute la page reste `.sb-landing` lui-même
(`overflow-x: hidden`), pour qu'un décalage négatif de bulle en bord
d'écran (ex. `left: -9vw`) ne provoque jamais de barre de défilement
latérale.

**Remplacer les maquettes par de vraies captures d'écran** : chaque
maquette CSS est prête à être remplacée par une vraie image, sans aucune
restructuration.
- Modules (`components/LandingPage.js`, tableau `MODULES`) : renseigner le
  champ `image` de l'entrée voulue avec un chemin sous `/public` (ex.
  `/screenshots/dashboard.png`) — la carte affiche alors cette image à la
  place de la maquette CSS (`components/ModuleMockup.js`, prop
  `imageSrc`).
- Composition (statique) du héros (`components/LandingPage.js`, constantes
  `HERO_LAPTOP_IMAGE`/`HERO_PHONE_IMAGE`) : même principe, un chemin sous
  `/public` pour la vue ordinateur et/ou la vue téléphone
  (`components/DeviceComposition.js`, props `laptopImage`/`phoneImage`).
- Carrousel (animé) du héros (`components/HeroCarousel.js`,
  `HERO_CAROUSEL_IMAGES` dans `components/LandingPage.js`) : tableau de
  `{ src, alt }`, chemins sous `/public` — dès qu'il contient au moins une
  entrée, le héros bascule automatiquement du `DeviceComposition` statique
  ci-dessus vers ce carrousel, qui fait défiler toutes les images en fondu
  enchaîné (4,2 s par image). `prefers-reduced-motion` coupe le défilement
  automatique — seule la première image reste affichée, statique.
  **En place** : trois photos sous `public/hero/` (fournies par l'équipe
  Doka, format paysage — `.sb-landing-carousel` en `aspect-ratio: 16/9`
  pour s'y adapter) montrant des commerçants en situation d'usage avec le
  tableau de bord Doka affiché sur leur téléphone. Fichiers assez lourds
  (1,6 à 2,1 Mo chacun, non compressés) — à optimiser avant une mise en
  production si le poids de page devient un souci.

Ces mécanismes coexistent avec la maquette CSS existante : tant qu'aucune
image n'est fournie (valeur `null`/tableau vide), la maquette construite
en CSS s'affiche normalement.

**Lisibilité des textes secondaires** : `--muted`/`--text-faint` sont
volontairement plus clairs sur `.sb-landing` que la même variable en mode
sombre de l'app (`:root[data-theme="dark"]`) — un site public, découvert
sans familiarité avec l'app, mérite un standard de lisibilité plus
généreux pour ses sous-titres/légendes que l'écran d'un utilisateur déjà
connecté. Les couleurs de marque (accent, emerald, amber, coral) ne
changent pas.

**`components/HomeLink.js`** : petit lien « ← Accueil » vers `/`, affiché
en haut à gauche des écrans atteignables directement depuis les boutons du
site vitrine (Se connecter, S'inscrire, Commencer l'essai gratuit) —
`app/login/page.js`, `components/PremierPaiement.js`,
`components/Reabonnement.js`. Toujours un lien statique vers `/` plutôt
que `router.back()` (contrairement à `components/LegalBackLink.js`) : ici
on veut précisément revenir au site vitrine, pas à la page précédente
quelle qu'elle soit.

## Centre de notifications

Une cloche (badge = nombre de notifications non lues) ouvre un panneau
listant les notifications de la boutique connectée, les plus récentes en
premier — placée dans la sidebar sur ordinateur (à côté du nom de la
boutique) et à côté du menu ☰ sur mobile. `lib/NotificationsProvider.js`
(même structure que `AuthProvider`) centralise l'état (liste, compteur non
lues, marquage individuel ou global) ; `components/NotificationBell.js` est
la partie visuelle, montée deux fois dans `Sidebar.js` (une seule visible à
la fois selon la largeur d'écran, l'autre masquée en CSS) pour partager le
même état sans dupliquer les requêtes.

**Six types de notifications**, générées uniquement côté base (jamais
insérées depuis le client — voir RLS plus bas) :

- **`abonnement_expire`** (commerçant) : dès que `subscription_expires_at`
  passe sous 3 jours. Générée par la fonction SQL
  `generer_notifications_expiration()`, appelée une fois par jour par
  `app/api/cron/expiration-reminders` (Vercel Cron, voir `vercel.json`,
  06:00 UTC). Une colonne `dedupe_key` (`abonnement_expire:<business_id>:<date
  d'expiration>`) avec un index unique **partiel** (`where dedupe_key is
  not null` — les autres types de notifications n'en posent pas) garantit
  qu'une échéance donnée ne génère jamais qu'une seule notification, même
  si la tâche tourne plusieurs fois le même jour ou que le commerçant se
  reconnecte entre-temps — contrairement à une vérification faite à chaque
  connexion (comme `verifierExpirationAbonnement`), qui aurait dupliqué la
  notification à chaque rechargement. La clause `on conflict (dedupe_key)`
  de la fonction doit répéter ce même prédicat (`where dedupe_key is not
  null`) pour que Postgres accepte de l'associer à cet index partiel —
  omis initialement, ce qui faisait échouer la fonction à chaque appel
  avec l'erreur `42P10` (« no unique or exclusion constraint matching the
  ON CONFLICT specification ») ; corrigé par
  `supabase-generer-notifications-expiration-onconflict-fix-migration.sql`.
  **En plus** de la notification en base, un e-mail de
  rappel est envoyé via Resend directement depuis cette route cron (seul
  usage restant de `RESEND_API_KEY`, voir « Notifications push (Web
  Push) » ci-dessus) — les deux canaux coexistent, et l'e-mail n'est
  envoyé que pour les boutiques réellement notifiées cette fois-ci (donc,
  comme la notification, une seule fois par échéance).
- **`paiement_a_verifier`** (administratrice) : créée immédiatement par un
  déclencheur SQL (`trg_notifier_admins_nouveau_justificatif`) dès qu'une
  ligne `paiements_abonnement` est insérée avec `statut = 'en_attente'` —
  donc à chaque envoi de justificatif (voir « Paiement manuel vérifié »
  ci-dessus). Une notification est créée pour chaque boutique
  `is_admin = true` ; ce même déclencheur déclenche aussi désormais une
  notification push (`app/api/push-admin-paiement`, voir « Notifications
  push (Web Push) » ci-dessus). Le message mentionne la formule du
  commerçant concerné (ex. « formule Clé en main (5 000 FCFA/mois +
  15 000 FCFA à l'installation) ») pour que l'administratrice sache
  immédiatement quel montant vérifier sans aller chercher l'information
  ailleurs.
- **`paiement_valide`** (commerçant) : insérée directement par
  `admin_mark_subscription_paid`
  (`supabase-confirmation-paiement-migration.sql`, pas un déclencheur
  séparé puisque la fonction gère déjà toute la validation) au moment où
  l'administratrice marque un paiement comme payé — avec la nouvelle date
  d'expiration en toutes lettres (« Votre paiement a été validé, votre
  abonnement est actif jusqu'au JJ/MM/AAAA. »). Jusqu'ici, rien ne
  prévenait le commerçant que son paiement avait été validé — il ne le
  découvrait qu'en revenant sur l'app.
- **`nouvelle_inscription`** (administratrice) : créée immédiatement par un
  déclencheur SQL (`trg_notifier_admins_nouvelle_inscription`) dès qu'une
  ligne `businesses` non-admin est insérée — donc à la première connexion
  d'un commerçant après confirmation de son e-mail (voir `ensureBusiness`
  dans `lib/AuthProvider.js`), pas à la soumission du formulaire
  d'inscription elle-même. Mentionne elle aussi la formule choisie. Pas
  d'e-mail pour ce cas (aucun mécanisme d'e-mail n'existait déjà pour les
  inscriptions).
- **`renouvellement_anticipe_en_attente`** (commerçant) : créée
  immédiatement par un déclencheur SQL dédié
  (`trg_notifier_commercant_renouvellement_anticipe`,
  `supabase-notifications-renouvellement-anticipe-migration.sql`) dès
  qu'une ligne `paiements_abonnement` est insérée avec
  `statut = 'en_attente'` **et** que la boutique a déjà un accès valide en
  cours (`actif`/`essai` avec `subscription_expires_at` dans le futur) —
  un renouvellement anticipé, jamais bloquant (voir le point 10 de
  « Fonctionnement du compte / abonnement » ci-dessus). Contrairement à
  `paiement_a_verifier`, cette notification vise la boutique elle-même,
  pas l'administratrice — un déclencheur séparé plutôt qu'ajouté à
  `notifier_admins_nouveau_justificatif`, puisque les deux visent des
  boutiques différentes.
- **`renouvellement_anticipe_rejete`** (commerçant) : insérée directement
  par `admin_reject_payment`
  (`supabase-admin-reject-payment-anticipe-migration.sql`, pas un
  déclencheur séparé puisque la fonction gère déjà tout le rejet) au
  moment où l'administratrice rejette un justificatif, uniquement si la
  boutique a — là aussi — déjà un accès valide en cours, même logique que
  ci-dessus. Sans cette notification, un rejet qui ne bloque rien (accès
  déjà valide, voir point 10) serait passé complètement inaperçu.

Le libellé + prix de chaque formule utilisé dans ces messages est
centralisé dans `libelle_formule(plan)` côté SQL
(`supabase-notifications-formule-migration.sql`) — duplique
volontairement `PLAN_PRICES`/`PLANS` de `lib/constants.js` (Postgres ne
peut pas importer de JS) et doit être mise à jour manuellement si les
prix changent côté application.

**Sécurité RLS** : la table `notifications` n'a de policy que pour
`select` et `update`, toutes deux limitées à
`business_id in (select id from businesses where owner_id = auth.uid())` —
un commerçant ne voit et ne peut marquer comme lues que ses propres
notifications, l'administratrice les siennes (dont ses
`paiement_a_verifier`). Aucune policy `insert`/`delete` pour le rôle
`authenticated` : toute création passe par les fonctions/déclencheurs
`SECURITY DEFINER` ci-dessus (comme les fonctions `admin_*` de « Espace
Administration »), jamais directement depuis le client.
`generer_notifications_expiration()` n'est accordée à aucun rôle client
(ni `authenticated` ni `anon`) — seule la route cron, avec la clé
`service_role`, peut l'appeler.

Nécessite `supabase-notifications-migration.sql` (voir Démarrage), à
exécuter après `supabase-businesses-admin-migration.sql` et
`supabase-paiements-manuels-migration.sql` — et, pour `paiement_valide`,
`supabase-confirmation-paiement-migration.sql` ; et, pour les deux
derniers types ci-dessus,
`supabase-notifications-renouvellement-anticipe-migration.sql` et
`supabase-admin-reject-payment-anticipe-migration.sql`. Le rappel d'expiration
planifié nécessite en plus `SUPABASE_SERVICE_ROLE_KEY` et `CRON_SECRET`
(voir `.env.local.example`) — sans elles, la route cron refuse de
s'exécuter (500) plutôt que de tourner sans protection ou sans les droits
nécessaires ; le reste du centre de notifications (cloche, panneau,
notification de justificatif) fonctionne normalement sans elles.

## Rapport de stock automatique — retiré

Cette fonctionnalité (rapport journalier/hebdomadaire du stock par
e-mail, `app/api/cron/stock-reports`) a existé un temps puis a été
retirée : jugée redondante, le stock étant déjà facilement consultable
dans l'application (page Articles). Retiré : la route cron elle-même,
son entrée dans `vercel.json`, le champ correspondant dans Paramètres, la
fonction SQL `boutiques_dues_rapport_stock()` et les colonnes
`businesses.rapport_stock`/`rapport_stock_jour_semaine`/`rapport_stock_dernier_envoi`
(`supabase-rapport-stock-retrait-migration.sql`, à exécuter une fois dans
Supabase). Les confirmations de commande par e-mail
(`businesses.notif_email`, `businesses.confirmation_email`) restent une
fonctionnalité distincte, jamais implémentée (aucun code n'envoie
réellement cet e-mail) — sa carte dans Paramètres a été retirée par la
suite, redondante avec « Notification push » une fois celle-ci ouverte à
toute boutique (voir « Notifications push (Web Push) » plus bas) ; les
colonnes elles-mêmes restent en base, inutilisées, au cas où cette
fonctionnalité serait construite plus tard — voir « Limitations connues »
en fin de document pour le principe à suivre si c'est le cas (adresse de
connexion par défaut, pas de champ à configurer séparément).

## Rapport hebdomadaire (annonce vers Trésorerie)

Désactivé par défaut (`businesses.rapport_hebdo_actif`), configurable
dans Paramètres, carte « Notification push » (partagée avec l'activation
push elle-même — voir « Notifications push » plus haut) : une fois par
semaine, au jour choisi, une **notification push d'annonce** informe que
le rapport de la semaine est prêt.

**Jamais de page de rapport dédiée — annonce redirigeant directement vers
Trésorerie.** Une première version construisait une page séparée
(`/rapport-hebdo`) qui recalculait elle-même CA/marge/top ventes/alertes
de stock. Retirée : son contenu faisait entièrement doublon avec des
modules déjà existants et déjà bien plus complets sur chaque point —
Trésorerie pour le CA/la marge, Statistiques pour le top ventes, Dashboard
pour les alertes de stock — pour un gain d'information nul et une surface
de code à maintenir en plus. La notification renvoie maintenant
directement vers **Trésorerie**, avec une nouvelle option de période
« Semaine » qui affiche le CA et la marge réelle de la semaine en cours.

**Le corps de la notification reste un message générique, jamais le
contenu chiffré directement** — un choix conservé de la version
précédente : le résumé (CA, marge...) n'apparaît jamais dans le texte de
la notification elle-même (visible même verrouillé, sur l'écran de veille
d'un téléphone), seulement un message unique
(`rapportHebdo.pushBody`, ex. « Votre rapport hebdomadaire est prêt,
consultez-le maintenant. »), identique pour la notification en cloche et
la notification push, dans la langue de la boutique
(`t(b.langue, "rapportHebdo.pushBody")`, `app/api/cron/rapport-hebdo`).

**« Semaine » comme nouvelle option de période dans le sélecteur déjà
existant de Trésorerie** (`app/(app)/tresorerie/page.js`, à côté de
Mois/Trimestre/Semestre/Année) : une répartition jour par jour des 7
derniers jours glissants (`buildJoursSemaine()`, même niveau de détail
qu'offre déjà `buildSemaines()` pour le mois courant — semaine → jours,
comme mois → semaines), dont la somme alimente directement les cartes CA
total/Marge totale déjà en place — aucun nouveau composant, seulement une
nouvelle donnée pour un mécanisme déjà générique
(`chartData`/`totaux` ne connaissent pas la notion de « semaine »,
seulement un tableau de buckets à sommer). Le tableau récapitulatif des 12
derniers mois sous le graphique, lui, reste inchangé quelle que soit la
période choisie (déjà le cas pour Mois/Trimestre/Semestre/Année avant ce
changement).

**Notification → `/tresorerie?periode=semaine`, lu une seule fois au
montage.** Cliquer sur la notification (cloche ou push, même mécanisme de
clic générique déjà en place — `components/NotificationBell.js`,
`data.url` + `notificationclick` dans `public/sw.js`) ouvre Trésorerie
avec ce paramètre de requête. La page le lit via
`new URLSearchParams(window.location.search)` dans un `useEffect` au
montage (même principe déjà en place pour `?tour=1` sur le Dashboard,
jamais le hook `useSearchParams` de Next — évite l'obligation d'un
`<Suspense>` autour de toute la page rien que pour ce cas), règle
`periode` sur "semaine" puis nettoie l'URL (`router.replace("/tresorerie")`)
pour ne pas re-déclencher si la page est rafraîchie ou partagée.

**Le bouton d'impression/export déjà existant sur Trésorerie sert aussi
pour ce cas — aucun système d'impression séparé.** Le rapport imprimé
(`.sb-tresorerie-print`, portail dans `<body>`, largeur ancrée à `178mm`)
affiche déjà des totaux dépendants de la période sélectionnée : avec
« Semaine » active, le CA/la marge imprimés reflètent donc automatiquement
la semaine en cours, sans aucune modification du mécanisme d'impression
lui-même.

**Une erreur d'enregistrement des réglages n'est plus silencieuse** :
`toggleRapportHebdoActif()`/`enregistrerRapportHebdoJour()`
(`app/(app)/parametres/page.js`) ignoraient auparavant l'erreur retournée
par la mise à jour Supabase — la case à cocher restait affichée comme
activée à l'écran même si l'écriture avait échoué en base (ex. si une
migration SQL n'a pas été appliquée sur le projet et qu'une colonne ou un
`GRANT` manque), donnant une fausse impression d'activation sans que le
rapport ne soit jamais réellement programmé. Corrigé : l'état local est
maintenant annulé et un message d'erreur affiché (même schéma que
`pushMsg` un peu plus haut sur la même page) si l'écriture échoue —
symétrique à `pushActifSurAppareil`
(`lib/push.js`), qui ne confirme lui aussi qu'un état côté navigateur,
jamais que l'abonnement est effectivement bien enregistré côté serveur
dans `push_subscriptions` : un abonnement affiché comme actif sur
l'appareil mais absent (ou périmé) côté serveur est une autre cause
plausible de notification jamais reçue malgré un indicateur d'état
rassurant, à vérifier directement dans la table le cas échéant.

**Migration** : `supabase-rapport-hebdo-migration.sql` — colonnes
`businesses.rapport_hebdo_actif` (boolean, false par défaut),
`rapport_hebdo_jour_semaine` (0 = dimanche … 6 = samedi, convention
PostgreSQL `extract(dow from ...)`, même principe que l'ancien
`rapport_stock_jour_semaine` retiré) et `rapport_hebdo_dernier_envoi`
(posée uniquement côté serveur, jamais par le client — absente du `GRANT
UPDATE`, même piège que `visite_guidee_vue` documenté plus bas : sans ce
grant, l'écriture depuis Paramètres échouerait silencieusement). Assouplit
aussi la policy RLS de `push_subscriptions` (jusque-là réservée aux
comptes admin, voir « Notifications push » plus haut) à toute boutique
propriétaire de ses propres abonnements — un commerçant classique doit
pouvoir s'abonner sur son appareil comme un compte admin le fait déjà.

**Simplifié à un canal unique — `supabase-rapport-hebdo-push-uniquement-migration.sql`** :
la première version proposait un choix WhatsApp/push
(`rapport_hebdo_mode`) ; simplifié ensuite à la notification push seule
— un seul bouton d'activation à connaître pour le commerçant (la même
carte Paramètres que les autres notifications push de l'app), et une
seule route à maintenir côté cron (plus de branche `wa.me`). Cette
migration supprime la fonction `boutiques_dues_rapport_hebdo()` puis la
colonne `rapport_hebdo_mode`, avant de recréer la fonction sans ce champ
— `create or replace function` refuse de changer le type de retour d'une
fonction existante, d'où l'ordre `drop function` → `alter table drop
column` → nouvelle `create function`. **À exécuter après**
`supabase-rapport-hebdo-migration.sql`, jamais avant.

**Correctif — colonne ambiguë `devise`
(`supabase-rapport-hebdo-devise-ambigue-migration.sql`)** : la fonction
`boutiques_dues_rapport_hebdo()` échouait en production avec `column
reference "devise" is ambiguous` (PostgreSQL 42702). Cause : `returns
table (..., devise text, langue text)` déclare implicitement une
variable PL/pgSQL par colonne de sortie — `devise` et `langue` portent
alors exactement le même nom que les colonnes `businesses.devise` et
`businesses.langue` lues par le `returning` de la requête interne,
rendant `returning id, name, devise, langue` ambigu (`business_id`/
`business_name` échappaient au problème puisque la requête renvoie
`id`/`name`, jamais `business_id`/`business_name`). Corrigé en
qualifiant explicitement `businesses.devise`/`businesses.langue` dans le
`returning` — signature de retour inchangée, donc `create or replace
function` suffit (contrairement au correctif ci-dessus). **À exécuter
après** `supabase-rapport-hebdo-push-uniquement-migration.sql`.

**Contrainte du plan Vercel actuel — leçon tirée de l'ancien rapport de
stock** : une seule exécution par jour, à heure fixe pour toutes les
boutiques (voir `vercel.json`), jamais une granularité horaire par
boutique — c'est exactement ce qui avait fait échouer le créneau horaire
personnalisé de l'ancien rapport de stock
(`supabase-rapport-stock-horaire-migration.sql`, retiré ensuite par
`supabase-rapport-stock-retrait-heure-migration.sql`). Le rapport
hebdomadaire ne propose donc qu'un jour de la semaine, jamais une heure,
et tourne une fois par jour (`app/api/cron/rapport-hebdo`, 7h,
`vercel.json`) en ne traitant que les boutiques dont c'est effectivement
le jour choisi aujourd'hui.

**Sélection atomique** : `boutiques_dues_rapport_hebdo()` (SECURITY
DEFINER, jamais grantée à `authenticated`) sélectionne les boutiques dues
et pose `rapport_hebdo_dernier_envoi = current_date` dans la même requête
(`update ... returning`), même principe que
`generer_notifications_expiration()` — une boutique due ne peut donc
jamais recevoir deux rapports le même jour, même si la tâche planifiée
tournait deux fois.

**Livraison** : notification en cloche systématique (centre de
notifications, voir plus bas — la boutique voit toujours l'annonce dans
l'app, même sans push activé sur aucun appareil) et, si le commerçant a
activé le push sur au moins un appareil, une vraie notification Web Push
en plus — envoyée directement depuis la route cron elle-même (pas via la
route dédiée `app/api/push-admin-paiement`, réservée aux alertes de
paiement admin) : plus simple, ce cron a déjà la clé service_role et les
clés VAPID sous la main, pas besoin d'un aller-retour HTTP supplémentaire
comme le fait le trigger Postgres de `notifier_admins_nouveau_justificatif()`.
La route ne calcule aucun contenu de rapport elle-même : sa seule tâche
est de déterminer les boutiques dues et de leur envoyer l'annonce
générique.

## Rappel quotidien « Commandes à emballer »

Chaque soir à 20h heure d'Abidjan, pour chaque boutique (Paramètres,
section « Notification push », activé par défaut —
`businesses.notif_commandes_a_emballer_actif`) : s'il reste au moins une
commande « à emballer », une notification en cloche et, si le push est
activé sur au moins un appareil, une vraie notification Web Push —
`app/api/cron/commandes-a-emballer`, même mécanisme Vercel Cron que les
3 autres tâches planifiées de ce projet (`vercel.json`, protégé par le
même `CRON_SECRET`). **Rien d'autre ne change** : aucun effet sur le
stock, les totaux d'une commande ni la caisse — une lecture seule suivie
d'une notification.

**« À emballer » = `commandes.statut = 'en_attente'` ET** (déjà soldée —
`commandes.solde`, posé uniquement par « Solder la commande », voir
« Acomptes » plus haut — **une commande « Réservée » non soldée n'est
jamais comptée** avant de l'être) **OU**, pour une commande sans aucun
acompte versé, pas en attente d'un paiement Mobile Money à livrer (seul
cas exclu : rien ne garantit que ce paiement sera reçu avant la
livraison) — en paiement à la livraison, en récupération en boutique, ou
déjà payée en totalité restent, eux, prêts quel que soit le mode de
paiement choisi. Jamais de notification à la création d'une commande :
uniquement ce rappel quotidien. La commande vient de Doka ou de la
boutique en ligne (voir « Boutique en ligne » plus bas) sans aucune
différence de traitement — les deux comptent exactement de la même
façon. Calculé par une fonction SQL dédiée, en lecture seule
(`commandes_a_emballer_par_boutique()`,
`supabase-commandes-a-emballer-migration.sql`).

**Un seul rappel par jour, jamais d'empilement** : une clé d'unicité par
boutique et par date (`notifications.dedupe_key`, même mécanisme que le
rappel d'expiration d'abonnement) empêche tout double envoi, même si la
tâche planifiée était rejouée le même jour. Avant d'insérer le rappel du
jour, tout rappel « Commandes à emballer » **non lu** de la veille (ou
plus ancien) est supprimé — un seul rappel visible à la fois dans le
centre de notifications tant que la liste reste non vide, jamais une
pile de rappels anciens ; un rappel déjà lu, lui, n'est jamais supprimé
(son historique reste consultable). Cette écriture se fait entièrement
en SQL (`enregistrer_notification_commandes_a_emballer()`), jamais via un
simple upsert PostgREST depuis la route : l'index unique sur `dedupe_key`
est un index **partiel** (`where dedupe_key is not null`), et PostgreSQL
exige de répéter ce même prédicat dans la clause `on conflict` pour le
cibler — un simple `on conflict (dedupe_key) do nothing` échoue avec
« there is no unique or exclusion constraint matching the ON CONFLICT
specification » (vérifié en local), ce qu'un upsert générique côté client
ne sait pas reproduire.

**Contenu** : « Commandes à emballer » / « Vous avez {n} commande(s) à
emballer : {numéros} » (3 numéros maximum, puis « et {k} autre(s) »),
textes impersonnels, vouvoiement, traductions fr/en selon la langue de
chaque boutique (contrairement au rappel d'expiration d'abonnement,
resté français uniquement). Le clic (cloche ou push) ouvre
`/commandes?statut=en_attente` — même principe que `?periode=semaine`
pour le rapport hebdomadaire ci-dessus (lu une fois au montage via
`window.location.search`, jamais `useSearchParams`, puis retiré de
l'URL).

**Planification : le cron Vercel existant suffit, pas besoin de
`pg_cron`.** Abidjan n'observe jamais l'heure d'été (UTC+0 toute
l'année) : `"0 20 * * *"` en UTC correspond donc exactement à 20h heure
d'Abidjan, sans conversion ni créneau horaire personnalisé par boutique
à gérer — une 4ᵉ entrée dans `vercel.json`, au même titre que les 3
tâches déjà en place, largement dans les capacités du plan Vercel Hobby
utilisé par ce projet (une exécution par jour, par tâche, à une heure
fixe choisie à la création — aucune limite de nombre de tâches qui
l'empêcherait). **L'heure est fixe à 20h dans cette version** : la
changer plus tard ne coûte rien (modifier la chaîne cron dans
`vercel.json` et redéployer), mais rester à une heure unique pour toutes
les boutiques, pas un réglage par boutique — même limite déjà documentée
pour le jour d'envoi du rapport hebdomadaire ci-dessus.

## Performance et fiabilité (ouverture mobile, requêtes, index, images)

**Cause réelle de « l'application ne s'ouvre plus sur téléphone » : aucun
filet de récupération après un déploiement.** Ce projet déploie très
souvent (chaque fonctionnalité livrée ici redéploie l'app) ; un onglet
resté ouvert — ou, plus souvent sur téléphone, une icône ajoutée à l'écran
d'accueil jamais réellement fermée entre deux visites — référence les
fichiers JS d'un déploiement précédent. Une fois ce déploiement remplacé
par le suivant, Next.js lève une `ChunkLoadError` (ou un échec d'import
dynamique) au moment de charger un de ces fichiers, et sans limite
d'erreur (`error.js`) nulle part dans le projet, l'app restait bloquée sur
un écran d'erreur générique (ou blanc) sans aucun recours — jusqu'à ce que
la personne pense elle-même à fermer et rouvrir l'app. Reproduit en
pointant ce diagnostic directement sur le site déployé
(`smartbiz-app-three.vercel.app`), viewport téléphone et réseau fortement
ralenti (Chrome DevTools Protocol, ~400 kbit/s, 400 ms de latence) : le
site lui-même s'est révélé sain sur un déploiement neuf (connexion,
tableau de bord, Nouvelle commande, Commandes, Stock, Trésorerie ouvrent
tous correctement, juste plus lentement) — aucune erreur JavaScript,
aucune requête en échec, aucune page blanche sur un premier chargement.
C'est précisément ce qui pointe vers un **vieux chunk périmé après
déploiement** plutôt qu'un bug du code lui-même : invisible tant qu'on
teste sur la dernière version, systématique pour qui garde l'app ouverte
d'un déploiement à l'autre.

**Corrigé par deux limites d'erreur (`app/error.js`, `app/global-error.js`)
et une détection dédiée (`lib/chunkErrorRecovery.js`)** : toute erreur dont
le message correspond à une `ChunkLoadError`/un échec d'import dynamique
déclenche un **rechargement automatique, une seule fois par onglet**
(`sessionStorage`, jamais `localStorage` — propre à cet onglet, jamais à
tous les appareils) pour éviter une boucle si l'erreur persistait pour une
tout autre raison. `app/error.js` couvre tout ce qui est rendu dans le
layout racine (où `AuthProvider` reste monté au-dessus, donc toujours
disponible) ; `app/global-error.js` est le filet ultime si le layout
racine lui-même échoue (aucun contexte de l'app disponible à ce
niveau-là — langue devinée depuis le navigateur, thème depuis
`prefers-color-scheme`). Pour toute autre erreur (pas un chunk périmé), un
simple écran avec un bouton pour recharger — plus jamais une page blanche
sans recours. `public/sw.js` (notifications push uniquement, aucun cache
hors ligne) reçoit en plus `skipWaiting()`/`clients.claim()` (une future
version de ce fichier prend effet immédiatement, sans attendre la
fermeture de tous les onglets) et un nettoyage défensif de tout Cache
Storage qu'une version antérieure aurait pu créer — sans effet aujourd'hui
(aucune ne le fait), une double précaution gratuite.

**Requêtes non bornées, corrigées sans changer aucun résultat affiché** :

- **Dashboard** chargeait l'historique **complet** des commandes livrées
  de la boutique (aucune limite de date), pour n'en afficher jamais plus
  que le mois en cours, le graphique (3 ou 6 mois selon le sélecteur) et
  les 5 dernières — désormais borné aux 7 derniers mois (une marge d'un
  mois au-delà des 6 affichables), même résultat affiché, remarquablement
  moins de lignes transférées dès que la boutique a plus de quelques mois
  d'historique. Le stock faible du même écran chargeait aussi `select("*")`
  sur tous les articles actifs (photo, prix, catégorie...) pour n'en lire
  que le nom et le stock — réduit aux deux colonnes réellement affichées.
- **Articles** recalculait la marge totale du stock filtré en chargeant
  **toutes** les lignes filtrées (sans pagination) pour les additionner
  dans le navigateur, à chaque changement de filtre ou de recherche — un
  parcours complet de la table à chaque frappe. Remplacé par un `SUM` posé
  côté base (`articles_marge_totale()`, `supabase-articles-marge-totale-
  migration.sql`, `security invoker` — les policies RLS s'appliquent
  normalement) : exactement la même formule, calculée une seule fois par
  PostgreSQL, sans jamais transférer les lignes elles-mêmes.
- **Liste des commandes** (et son export Excel, qui partageait la même
  sélection) embarquait, pour chaque commande de chaque page, le prix de
  vente/d'achat/les frais annexes/la photo de chaque article vendu et les
  coordonnées complètes du client — alors que ni la liste à l'écran ni
  l'export n'en lisent jamais que le nom. Réduit aux colonnes
  effectivement affichées.

**Index manquants, migration additive** (`supabase-index-performance-
migration.sql`, à exécuter une fois, de préférence hors forte affluence —
`commandes`/`commande_lignes` grandissent avec l'historique et n'avaient
jusqu'ici aucun index au-delà de leur clé primaire) : `commandes
(business_id, statut, created_at desc)` — la table la plus interrogée de
toute l'app (Dashboard, liste des commandes, rappel « Commandes à
emballer », Trésorerie...) ; `commandes(client_id)` pour l'historique
d'une fiche client ; `commande_lignes(commande_id)` et
`commande_lignes(article_id)` — une référence vers une autre table
n'est **jamais** indexée automatiquement côté référençant en PostgreSQL,
contrairement à une idée reçue, ce qui obligeait un parcours complet de
`commande_lignes` pour retrouver les lignes d'une seule commande ou d'un
seul article ; `articles(business_id, actif)` et
`articles(business_id, categorie_id)` ; `clients(business_id, actif)` ;
`push_subscriptions(business_id)`. Chaque index testé sur une base
PostgreSQL locale (création propre, requête de vérification incluse dans
le fichier, `EXPLAIN` confirmant qu'il peut être utilisé).

**Images téléversées, redimensionnées avant envoi** (`lib/imageResize.js`,
appelé depuis `components/ImageUploadField.js`) : une photo plus large que
1600 px sur son plus grand côté (typiquement une photo prise directement
avec un téléphone, plusieurs Mo) est redessinée sur un `<canvas>` à cette
taille avant d'être envoyée — jamais affichée ailleurs dans l'app plus
grande qu'une vignette, donc aucune différence visible. PNG reste en PNG
(jamais basculé en JPEG, qui perdrait une transparence de logo) ; les
autres formats ressortent en JPEG (qualité 88 %, déjà le format utilisé
partout ailleurs pour une photo d'article) ; si le réencodage ne fait pas
gagner de place, le fichier d'origine est envoyé tel quel. **Volontairement
désactivé** (`resize={false}`) pour un justificatif de paiement
(`components/PaiementAbonnement.js`, la lisibilité d'un document prime) et
pour le QR code Wave (`app/(app)/admin/page.js`, une compression avec
perte pourrait le rendre illisible par un scanner) — un réglage par appel,
jamais une bascule globale.

**Vérifié et laissé inchangé** (pistes du cahier des charges qui ne sont
pas des bugs, après vérification) : le sondage du centre de notifications
(`lib/NotificationsProvider.js`, une fois par minute, déjà raisonnable
pour un contenu qui ne change que quelques fois par jour) ; aucun sondage
périodique côté boutique en ligne (la liaison avec le site NHL fonctionne
en sens inverse — le site NHL appelle l'API de Doka à la création d'une
commande, Doka n'interroge jamais le site NHL) ; `recharts` (Dashboard,
Trésorerie, Admin) n'est importé que dans ces 3 pages, jamais dans un
composant partagé (Sidebar, mise en page) — Next.js le découpe déjà par
route, aucune autre page ne le charge ; les polices Google Fonts du layout
racine utilisent déjà `display=swap` (jamais de texte invisible en
attendant leur chargement).

**Limites des offres gratuites à surveiller** (vérifié dans le code et la
configuration, rien ne peut être automatisé depuis le dépôt — tout se
règle dans les tableaux de bord respectifs) :

- **Vercel, offre Hobby** : explicitement réservée à un usage personnel
  non commercial dans les conditions de Vercel — à vérifier/décider avec
  l'administratrice, Doka étant un produit commercial (abonnements
  payants). Le nombre de tâches planifiées (4 avec ce dépôt) n'est plus un
  facteur limitant sur cette offre, mais chacune ne peut s'exécuter qu'une
  fois par jour, à l'heure choisie dans `vercel.json` (déjà la contrainte
  suivie par les 4 tâches de ce projet). La durée maximale d'une fonction
  serverless (route `/api/...`) est limitée sur cette offre : les routes
  cron qui bouclent sur chaque boutique concernée (rappel d'expiration,
  rapport hebdomadaire, Commandes à emballer) grandiront avec le nombre de
  boutiques actives — à surveiller dans l'onglet Functions/Logs du tableau
  de bord Vercel si ce nombre croît fortement.
- **Supabase, offre gratuite** : stockage de fichiers limité (photos
  d'articles, logos, justificatifs, QR codes, PDF de confirmations
  publiques) et bande passante sortante limitée par mois — les deux
  profitent directement du redimensionnement d'images ci-dessus. Taille de
  base de données limitée : à surveiller à mesure que l'historique des
  commandes grandit (Paramètres du projet Supabase, onglet Usage/Database).
  Un projet gratuit inactif peut être mis en pause après une période sans
  activité — sans incidence tant que des commerçants utilisent l'app
  régulièrement.

Ces deux derniers points se vérifient et se gèrent entièrement dans les
tableaux de bord Vercel/Supabase, jamais depuis ce dépôt.

## Dépenses de caisse, frais annexes multiples et choix de l'origine d'un paiement fournisseur

Trois évolutions du module Achats (`module_achats_actif`), livrées
ensemble car elles partagent le même modèle « Prélever sur » entre les
deux lignes du journal de caisse (`fonds_roulement` et `marge_reelle`,
voir « Trésorerie » plus haut). Trois migrations SQL additives à
exécuter manuellement avant la fusion :
`supabase-caisse-depenses-migration.sql`,
`supabase-commande-fournisseur-frais-migration.sql` (après la
précédente **et** `supabase-commandes-fournisseurs-migration.sql`) et
`supabase-paiement-fournisseur-origine-migration.sql` (après les deux
précédentes).

**Dépenses de caisse.** Jusqu'ici, la Caisse ne suivait que les sorties
liées à un achat de stock (`enregistrer_sortie_achat()`). Les sorties
qui ne sont pas des achats — campagne et marketing, cadeaux hors stock,
abonnements et souscriptions, emballage, transport, autre — ont
désormais leur propre table `caisse_depenses` et leur propre fonction
`enregistrer_depense()` : la boutique choisit explicitement de prélever
sur la **marge disponible** (par défaut, hors dîme à verser) ou sur le
**fonds de roulement**, sans aucun complément automatique d'une ligne à
l'autre si le solde choisi est insuffisant — refus net, montant
manquant indiqué. Une dépense n'est jamais modifiable ni supprimable :
le bouton « Annuler la dépense » (motif obligatoire) crée l'écriture
inverse exacte, qui remet l'argent sur sa ligne d'origine, jamais sur
l'autre. Bouton « Enregistrer une dépense » et lien « Voir les
dépenses » dans la section Caisse de la Trésorerie ; la page Dépenses
liste par pages de 10, filtre par période et par catégorie, affiche le
total par catégorie et la « Marge après dépenses » (marge réelle de la
période moins les dépenses prélevées sur la marge). Les dépenses (et
leurs annulations) apparaissent aussi dans le journal de caisse
existant, avec son filtre par type, son aperçu, son PDF et son export
Excel — aucun code neuf nécessaire là, le filtre `depense` s'ajoute
simplement à ceux déjà en place.

**Frais annexes multiples sur une commande fournisseur.** Le champ
unique « Frais annexes prévus » est remplacé par une liste de frais
(`commande_fournisseur_frais`) : libellé, date, montant (avec le même
convertisseur de devise que le coût d'achat), ajoutables tant que la
commande n'est ni reçue ni annulée. La migration reprend chaque frais
prévu déjà saisi (montant supérieur à zéro) comme premier frais
« Frais prévus », sans toucher à l'ancienne colonne ni perdre de
donnée — elle reste en base, à titre d'archive, mais n'est plus jamais
écrite par l'application. Un frais reste modifiable ou supprimable
tant qu'aucun paiement ni aucune réception ne l'a utilisé ; dès qu'il
l'est (`montant_reparti > 0` ou payé immédiatement), il se verrouille
(icône de cadenas) — une erreur se corrige alors par une écriture
inverse, jamais par une modification en place. Le bouton « Ajouter des
frais supplémentaires » propose une case « Payer maintenant » (mode
Mobile Money, Espèces ou virement, avec le même choix d'origine que
ci-dessous) qui enregistre aussitôt le paiement correspondant et
verrouille ce frais précis, mais seulement une fois ce paiement
réellement passé — jamais avant, pour qu'un paiement resté en échec ne
laisse jamais un frais verrouillé sans argent réellement sorti. À la
création d'une réception depuis la commande, le champ « frais annexes
réels » est pré-rempli avec ce qui reste à répartir (total des frais
moins déjà réparti), ajustable avant validation ; la validation reporte
le montant réellement utilisé sur les frais existants, du plus ancien
au plus récent, et crée au besoin un frais « Ajustement » si la
réception consomme plus que ce qui restait à répartir. Annuler une
réception restitue exactement ce qu'elle avait réparti et supprime cet
« Ajustement » s'il n'a plus d'usage ; comme pour le stock, seule la
réception la plus récente à avoir réparti un frais donné peut être
annulée. Le bon de commande PDF reste visuellement inchangé : toujours
un seul total de frais annexes, jamais le détail interne des frais.

**Choix de l'origine d'un paiement fournisseur.** `enregistrer_sortie_
achat()` prenait jusqu'ici toujours la sortie en priorité sur le fonds
de roulement, un complément depuis la marge disponible n'étant qu'une
option calculée par l'écran lui-même. Quand ce complément dépassait
lui-même la marge disponible, le bouton de confirmation se contentait
de se griser sans jamais expliquer pourquoi — lu comme un paiement
refusé pour « montant non disponible » sans autre explication. La page
d'enregistrement d'un paiement fournisseur (marchandise ou frais
annexes) propose désormais « Prélever sur » avec les deux lignes,
soldes affichés, Fonds de roulement par défaut : si la ligne choisie ne
suffit pas, un message nomme exactement ce qui lui manque, avec la
possibilité de compléter avec l'autre ligne si elle suffit (tracé comme
un transfert dans le journal) ; si les deux lignes réunies ne suffisent
toujours pas, le paiement est refusé avec le montant total manquant et
un lien direct vers « Apport de fonds ». La date du paiement peut être
dans le passé, jamais avant la date de départ de la caisse (message
invitant à ajuster le solde d'ouverture ou à faire un apport de fonds)
ni dans le futur. Tout reste atomique, verrouillé par boutique,
protégé contre le double clic par une clé d'idempotence, et plafonné au
reste dû.

## Présentation cohérente : informations à gauche, actions regroupées à droite

Passe de cohérence de l'interface, livrée en trois temps (commandes
clients/clients/Nouvelle commande ; stock/articles/achats/réceptions/
inventaire/Caisse/Trésorerie ; tableau de bord/catalogue/paramètres/
administration/abonnement/aide), sans aucun changement de logique
métier, de stock, de coûts, de caisse ni de documents imprimés — pas de
migration. Règle appliquée à chaque écran repris : sur une page de
détail, la colonne de gauche ne porte que des informations et des
historiques de consultation (aucun bouton), la colonne de droite reste
fixe pendant le défilement et regroupe le récapitulatif puis toutes les
actions ; un bouton non applicable au statut est masqué, jamais
seulement grisé ; l'action destructrice (Annuler) reste séparée et
discrète, en bas. Sur téléphone, tout repasse en une seule colonne,
actions après le récapitulatif. Repris de la mise en page en deux
colonnes déjà en place (commande fournisseur, réception — voir plus
loin dans ce document) plutôt qu'une nouvelle construite à côté.

**Détail d'une commande client** : les boutons « Ajouter un acompte »,
« Solder la commande », « Ajouter/modifier une remise » et « Ajouter/
modifier un commentaire », auparavant posés sur leurs cartes
respectives, rejoignent désormais le bloc d'actions à droite, sous le
récapitulatif — les cartes Acomptes/Retours ne sont plus que des listes
de consultation. « Imprimer / PDF » devient deux actions visibles
séparément, « Confirmation » et « Envoyer sur WhatsApp » (toutes deux
ouvrent le même aperçu existant, rien de nouveau en dessous).

**Liste des commandes** : une recherche par nom de client s'ajoute au
filtre de statut, désormais un menu déroulant (même composant que
Articles) plutôt qu'une pastille parmi d'autres — jamais confondu avec
le filtre boutique en ligne. Le chiffre d'affaires affiché (écran et
export Excel) est désormais net de la remise, comme partout ailleurs où
ce total est agrégé.

**Clients** : le formulaire « Nouveau client », auparavant affiché en
ligne sur la liste, devient sa propre page (`/clients/nouveau`), même
validation (téléphone obligatoire, doublon refusé). La fiche d'un
client affiche maintenant l'historique réel de ses commandes (numéro,
date, statut, montant net), paginé à 10, à gauche ; les informations et
les statistiques (total acheté, dernier achat, produit favori) rejoignent
le récapitulatif à droite avec les actions (Modifier, Désactiver ou
Supprimer, Réactiver).

**Nouvelle commande** : déjà construite en deux colonnes avec des
sections titrées (une évolution d'une session précédente) — seules les
deux listes d'articles (ajoutés, offerts) passent en cartes empilées sur
téléphone comme le reste de l'application, sans autre changement.

**Tableaux sans défilement horizontal** : nouvelle classe CSS partagée
`sb-table-cards` — un tableau construit avec peut toujours défiler sur
un ordinateur si la fenêtre est vraiment trop étroite (aucune colonne
n'est jamais coupée), mais se transforme en cartes empilées (une par
ligne, libellé : valeur) en dessous de 680px plutôt que de forcer un
défilement latéral sur téléphone — y compris un éventuel pied de
tableau (ligne de total). Appliquée à la quasi-totalité des tableaux de
l'application : il ne reste plus, à dessein, que deux sous-pages de
modification d'une commande client (lignes et retour), hors du
périmètre des trois temps de cette passe.

**Deuxième temps : stock, articles, achats, réceptions, inventaire,
Caisse, Trésorerie.**

**Commande fournisseur** : même principe qu'une commande client —
articles commandés, frais annexes, historique des paiements (lecture
seule, plus aucun bouton « Enregistrer un paiement »/« Enregistrer un
remboursement » sur cette carte) et réceptions liées à gauche ;
récapitulatif puis actions à droite (Marquer commandée/Réceptionner en
premier, Effectuer le paiement si un reste est dû, Effectuer un
remboursement si des paiements ont été faits, Télécharger le PDF, puis
Supprimer le brouillon/Annuler séparés en bas). L'historique des
paiements affiche désormais « Paiement » ou « Remboursement » en couleur
plutôt qu'un signe + ou -, comme partout ailleurs. Les pages « Effectuer
le paiement » et « Effectuer un remboursement » existaient déjà (issues
d'une étape précédente) : seuls leurs libellés et leur position
changent, plus un choix de paiement concerné (facultatif, pré-remplit et
plafonne le montant) et un plafond explicite sur le remboursement — la
fonction appelée côté base ne change pas.

**Réception** et **fiche article/fournisseur/inventaire** : même
principe — informations/historiques à gauche, actions regroupées à
droite (masquées selon le statut, destructrices séparées en bas) ; les
fiches article, fournisseur et inventaire, jusque-là à une seule colonne
étroite, passent dans cette même mise en page à deux colonnes. La fiche
fournisseur affiche elle aussi « Paiement »/« Remboursement » en couleur
plutôt qu'un signe.

**Listes** : recherche et filtre de statut en menu déroulant ajoutés là
où ils manquaient (réceptions, inventaires), complétant ceux déjà
présents (commandes fournisseurs, fournisseurs, articles) ; les filtres
de catégorie ou de période, qui ne sont pas des statuts, restent des
pastilles comme avant. Tous les tableaux de ces écrans passent en cartes
empilées sur téléphone.

**Troisième temps (dernier) : tableau de bord, catalogue, paramètres,
administration, abonnement, aide.** Catalogue, Paramètres, Changer de
formule et Aide suivaient déjà les règles communes (une carte par
réglage, un bouton principal par tâche, aucun tableau à filtrer) : aucun
changement nécessaire sur ces quatre écrans.

**Fiche commerçant (administration)** : passait en une seule colonne
étroite avec les actions mélangées à la fiche d'information ; passe
elle aussi en deux colonnes — informations et justificatif de paiement
à gauche, toutes les actions regroupées à droite (Valider/Marquer payé
en premier si un justificatif attend, puis Rejeter, les bascules de
rôle/modules, Supprimer définitivement séparé et discret en bas).

**Tableau de bord, Administration (page générale), Statistiques,
historique des paiements d'abonnement** : seuls les tableaux
passent en cartes empilées sur téléphone — ces écrans n'avaient pas
d'action à regrouper ni de colonne à réorganiser.

Avec ce troisième temps, la classe `sb-table-cards` couvre désormais la
quasi-totalité des tableaux de l'application (voir l'exception ci-dessus).

### Correction (commandes clients) : lignes compactes et menu « Actions »

Retour en arrière partiel sur la liste et le détail d'une commande
client (premier temps ci-dessus), à la suite d'un retour direct sur ces
deux écrans précis — le reste de la passe de cohérence (clients,
Nouvelle commande, achats, administration...) n'est pas concerné.

**Liste des commandes** : les cartes de quatre lignes par commande sur
téléphone disparaissent, remplacées par une ligne compacte par
commande — numéro (police à chasse fixe), client et date à gauche ;
montant et pastille de statut à droite — séparées par un simple filet,
dans un seul conteneur, sans défilement horizontal. Sur ordinateur, un
tableau classique (comme avant la refonte) plutôt que des cartes. La
recherche par client, le filtre de statut en menu déroulant, le filtre
Boutique en ligne, l'export Excel, l'indicateur des commandes en
attente et la pagination restent inchangés.

**Détail d'une commande** : nouvel ordre sur téléphone — en-tête
(retour, numéro, statut, client, date), articles, puis cadeaux offerts
dans leur propre tableau (jamais un badge au milieu des articles
vendus), livraison et paiement (acomptes en simple liste de
consultation), remise et commentaire, retours, et enfin le
récapitulatif, sans aucun bouton entre lui et les articles. Toutes les
actions rejoignent un unique bouton « Actions », qui ouvre un menu
déroulant juste au-dessus de lui : fixé en bas de l'écran sur téléphone
et tablette, dans le volet fixe à droite sur ordinateur (`grid-row: 1`
sur `.sb-split-aside`, voir `app/globals.css`, permet désormais de
placer ce volet n'importe où dans le DOM — y compris tout à la fin,
pour que le récapitulatif ferme la page sur téléphone — sans perdre son
épinglage en haut sur ordinateur). Le contenu du menu dépend du statut :
- *En attente de livraison* : Marquer livrée, Modifier la commande,
  Ajouter/modifier une remise, Ajouter/modifier un commentaire, Voir la
  confirmation, Envoyer sur WhatsApp, puis Annuler la commande (rouge,
  séparée en bas).
- *Réservée* (acompte versé, non soldée) : Ajouter un acompte, Solder
  la commande, puis les mêmes choix que ci-dessus (Modifier, remise,
  commentaire, confirmation, WhatsApp, Annuler).
- *Livrée* : Retour (si un article est encore retournable), Voir la
  confirmation, Envoyer sur WhatsApp.
- *Annulée* : Voir la confirmation uniquement.

« Ajouter/modifier une remise » et « Ajouter/modifier un commentaire »
ne figuraient pas dans la liste demandée pour ces menus ; ils y restent
néanmoins (pour les deux statuts « en attente ») afin de ne retirer
aucun accès à ces deux fonctionnalités existantes, faute d'un autre
chemin proposé vers elles — un choix assumé, à confirmer. Le menu se
ferme en touchant en dehors ou avec Échap (qui rend le focus au
bouton), chaque choix reste un bouton standard donc accessible au
clavier, et une action qui écrit en base (Marquer livrée, Solder,
Annuler) est protégée contre le double clic le temps de son
exécution.

**Non traité pour l'instant, à la demande expresse du commerçant** :
regrouper l'acompte dans la carte « Paiement » de Nouvelle commande.
Un point du message restait ambigu (le mode de règlement décrit,
« Paiement à la livraison ou Récupération en boutique », mélange deux
champs aujourd'hui distincts et indépendants — le mode de paiement et
le choix livraison/récupération) ; le commerçant a demandé de ne rien
changer sur ce point dans l'immédiat et d'y revenir plus tard. Nouvelle
commande reste donc exactement comme à la fin du premier temps.

### Correction (photos) : articles, cadeaux et retours sur téléphone

La conversion des tableaux en cartes empilées sur téléphone
(`.sb-table-cards`, voir « Mise en page commune ») masquait une
information que ces cartes ne reproduisaient pas : `td[data-label=""]`
(la règle utilisée pour les cellules sans libellé, dont les miniatures
de photo) est tout simplement cachée sur téléphone — une miniature
d'article disparaissait donc entièrement dès qu'un tableau passait en
cartes, sans qu'aucun écran n'y échappe.

**Détail d'une commande, articles et cadeaux offerts** : sur téléphone,
une ligne par article remplace les quatre lignes libellé/valeur
précédentes — miniature (50px pour les articles vendus, 42px pour les
cadeaux, icône de repli si l'article n'a pas de photo), nom tronqué sur
deux lignes au maximum, puis « quantité × prix unitaire » (coût de
revient pour un cadeau, avec la pastille « Offert ») sur une ligne, et
le sous-total aligné à droite. Le tableau reste strictement inchangé
sur ordinateur — deux rendus distincts du même contenu
(`.sb-responsive-table-wrap` / `.sb-responsive-cards-wrap` dans
`app/globals.css`), togglés par largeur d'écran plutôt qu'une
transformation CSS du même balisage, puisque « quantité × prix
unitaire » fusionné sur une seule ligne n'existe nulle part dans le
tableau ordinateur (colonnes séparées).

**Règle générale appliquée partout ailleurs** : plutôt que de dupliquer
le rendu mobile sur chaque écran, une nouvelle variante de
`.sb-table-cards` (sélecteur `:has()`, cellules marquées
`data-photo`/`data-title`/`data-meta`/`data-value`) passe la ligne en
grille à 2 colonnes sur téléphone — la photo à gauche sur toute la
hauteur de la ligne, le nom en titre (toujours en première position,
`grid-row: 1`, quelle que soit sa place réelle dans le tableau), et les
champs restants en lignes libellé/valeur compactes comme avant,
désormais sans jamais perdre la photo. Appliqué à la fiche de stock
(`articles`), aux lignes d'un inventaire (`inventaire/[id]`), et au
formulaire de retour (`commandes/[id]/retour`, qui utilisait encore
l'ancien défilement horizontal `.sb-table-scroll` — converti au passage
à `.sb-table-cards`, sans aucun changement de logique de retour). Ces
trois écrans gardent leur miniature existante (`.sb-thumb-upload`,
36px, bordure pointillée) — ni sa taille ni son style ne changent,
ordinateur comme téléphone : seule sa disparition sur téléphone est
corrigée. `.sb-article-photo` (50/42px, sans bordure) reste réservée au
rendu mobile dédié des articles et cadeaux du détail d'une commande
ci-dessus, demandé avec cette taille précise — une première version de
cette correction l'avait étendue par erreur aux tableaux desktop
d'`articles` et `inventaire/[id]`, repérée en vérification visuelle et
corrigée avant de livrer.

Une deuxième anomalie, antérieure à cette correction mais plus visible
depuis que les photos réapparaissent à côté : une cellule combinant
`data-label` et la classe `.sb-nom-tronque` (ex. la colonne
« Catégorie ») affichait son libellé collé à sa valeur sur téléphone,
deux règles CSS de même spécificité se disputant l'affichage de la
cellule. Réglé par une règle légèrement plus spécifique, seulement sur
téléphone, sans toucher à l'usage de `.sb-nom-tronque` ailleurs
(fiche détaillée, documents imprimés).

**Écrans audités, hors cause** : les lignes des commandes fournisseurs
et des réceptions (`achats/commandes/[id]`, `achats/[id]`) n'ont jamais
affiché de photo dans leur tableau — rien n'y a donc été ajouté, pour
ne pas élargir la demande (restaurer, pas enrichir). Le catalogue
imprimable utilise sa propre grille de fiches avec photo, jamais
`.sb-table-cards` — non concerné. Les deux tableaux (« articles
ajoutés », « cadeaux offerts ») et le récapitulatif de Nouvelle commande
ont également été vérifiés : le récapitulatif affichait déjà une photo
par ligne (bloc `.sb-recap-ligne`, non concerné par la conversion en
cartes) ; les deux tableaux de saisie, eux, n'ont jamais affiché de
photo — également hors cause. Dans ces deux tableaux, le bouton de
suppression d'une ligne (`data-label=""`, donc caché sur téléphone, comme
l'étaient les miniatures ailleurs) reste un point séparé, non corrigé
ici faute d'avoir été signalé dans cette demande.

**Carte « Livraison et paiement »** (détail d'une commande) : nouvelle
classe dédiée à l'écran (`.sb-info-grid`/`.sb-info-grid-block`, dans
`app/globals.css`), copiée visuellement de `.sb-receipt-print-info`
(utilisée par le document imprimé, `components/Receipt.js`) mais sous
un nom distinct et des couleurs liées au thème (`var(--muted)`,
`var(--line)`, plutôt que les couleurs figées du papier) — l'impression
reste donc identique, et l'écran suit désormais le mode sombre, jamais
garanti avec des couleurs imprimées en dur. Sur téléphone, une seule
colonne (au lieu de deux colonnes étroites) et un simple filet entre les
deux blocs (client / livraison-paiement) plutôt qu'un pointillé sous
chaque ligne, cumulé à chaque ligne de deux blocs très resserrés —
ordinateur inchangé.

### Correction (chevauchements, listes téléphone, détail commande, commandes fournisseurs)

Nouvelle correction de présentation, sans aucun changement de logique
métier, de calcul, de stock ni de caisse, ni de migration — remplace la
précédente demande sur les photos d'articles (déjà livrée et fusionnée
ci-dessus, non concernée par celle-ci).

**Ordinateur : chevauchement du récapitulatif sur le tableau** —
signalé sur la fiche d'un inventaire (le bloc « Récapitulatif » passait
par-dessus le tableau, qui dépassait lui-même de sa zone). Cause
trouvée dans `.sb-split-col-1` (`app/globals.css`) : `minmax(0, 1fr)`
sur la piste de grille l'empêche de grandir au-delà de sa part, mais
l'élément qui s'y trouve garde par défaut une largeur minimale
automatique basée sur le contenu de ses enfants — un `<table>` en
`table-layout: auto` (valeur par défaut) ne respecte pas vraiment
`width: 100%` quand son contenu l'exige, et poussait donc sa boîte
au-delà de la piste, débordant visuellement sur la colonne 2 (peinte
par-dessus, étant la plus récente dans l'ordre d'empilement). Corrigé en
ajoutant `min-width: 0` (l'élément peut enfin rétrécir jusqu'à la taille
de sa piste) et `overflow-x: hidden` (tout débordement résiduel est
coupé plutôt que visible) à `.sb-split-col-1` ; `overflow-y: visible`
explicite à côté, pour ne pas laisser le navigateur basculer cet axe sur
`auto` par effet de bord (une valeur « visible » à côté d'une valeur
différente sur l'autre axe est recalculée en `auto` par la
spécification CSS) — aucun menu déroulant ne vit dans cette colonne, le
risque est nul. Avec `overflow-x: hidden` seul, un nom d'article très
long sans espace coupait encore le texte n'importe où plutôt
qu'avec l'ellipse au milieu voulue (`.sb-nom-tronque` ne fait plus rien
une fois que les 100 % de la colonne se sont eux-mêmes élargis avec le
contenu) : `table-layout: fixed`, ajouté uniquement sur les tableaux de
ces pages de détail (`.sb-split-col-1 table.sb-table`, jamais `.sb-table`
partout, pour ne pas resserrer les tableaux hors de ce contexte), fige
la largeur des colonnes d'après l'en-tête et rend la troncature
réellement active — trois de ces tableaux ont reçu une largeur explicite
sur leur colonne « Article » à cette occasion (`achats/[id]`,
`inventaire/[id]`, `nouvelle`, qui n'en avaient pas besoin avant). La
colonne du volet passe au passage de 360px à 300px, plus proche de ce
qui a été demandé. Neuf écrans utilisent ce motif
(`.sb-split`) : détail d'une commande, d'une commande fournisseur, d'une
réception, d'une fiche article/fournisseur/inventaire, fiche commerçant
(administration) et Nouvelle commande — tous vérifiés à 1024/1280/1440/
1920px, clair et sombre, aucun autre défaut constaté. Caisse, Dépenses,
rapports/statistiques, catalogue et abonnement n'utilisent pas ce motif
(pas de volet récapitulatif fixe) : aucun risque de chevauchement de ce
type, non concernés.

**Téléphone : retour aux listes en lignes compactes** — les listes
converties en cartes empilées (`.sb-table-cards`) retrouvent une ligne
unique par enregistrement (même motif déjà construit pour la liste des
commandes : visuel à gauche, titre/sous-titre au milieu, montant/pastille
à droite), sur `clients`, `articles` (uniquement le tableau principal —
les tableaux « Marge réelle » et « Historique de réapprovisionnement »,
analytiques et non navigables, gardent leur présentation en cartes),
`inventaire`, `achats/receptions` et `achats/commandes`. Le tableau
ordinateur ne change pas (toujours affiché à partir de 681px, seule la
liste compacte lui est désormais substituée en dessous). Nouvel avatar
rond à initiales pour une cliente (`.sb-avatar-initiales` — fonction
partagée `initiales()` dans `lib/format.js`, déjà utilisée par
`ClientSelect`) : uniquement la couleur d'accent choisie par le
commerçant (jamais de couleur fixe ni différente d'une cliente à
l'autre), fond en teinte légère obtenue par mélange avec la couleur de
carte du thème courant (`color-mix()`, s'adapte donc tout seul au clair
et au sombre), contour et lettres dans cette même couleur — utilisé sur
la liste des commandes et celle des clientes. Articles : photo 48px
(repli comme ailleurs si absente), nom tronqué au milieu, code et
catégorie en sous-titre, prix puis état du stock coloré à droite.
Commandes fournisseurs : jusqu'à 3 photos d'articles qui se chevauchent
légèrement (36px, `.sb-order-row-photo-stack`), tirées des lignes de la
commande (`articles(image_url)` ajouté à la sélection existante — une
lecture de plus, aucun calcul touché). Catalogue et Stock, cités dans la
demande, ne sont pas concernés : Stock n'est qu'un repère de navigation
vers trois autres écrans (pas de liste), Catalogue est une grille de
partage client imprimable/WhatsApp avec sa propre présentation, pas une
liste de navigation.

**Détail d'une commande, même ordre des blocs sur ordinateur et sur
téléphone** — « Livraison et paiement » (sous-titre « Client » : nom,
téléphone, adresse, e-mail ; sous-titre « Livraison & paiement » :
livraison, frais de livraison, paiement — deux sous-blocs côte à côte
sur ordinateur, une seule colonne sur téléphone, un simple rendu
responsive de `.sb-info-grid`, pas deux marquages distincts), avec les
Acomptes à la suite dans cette même carte (liste de consultation avec
date, aucun bouton — « Ajouter un acompte »/« Solder la commande »
vivent dans le menu Actions), puis « Articles » avec « Cadeaux offerts »
en sous-partie de cette même carte (jamais une carte séparée), puis
Remise et Commentaire — chacun sa propre carte — puis les retours s'il y
en a. Le récapitulatif et le bouton Actions restent dans la colonne de
droite, fixe pendant le défilement sur ordinateur (`grid-row: 1` sur
`.sb-split-aside`, qui l'épingle en haut de cette colonne quel que soit
son ordre réel dans le DOM — placé juste avant les retours pour qu'ils
restent le dernier bloc sur téléphone). Correction d'un doublon : cette
carte avait auparavant deux rendus marqués `.sb-only-desktop`/
`.sb-only-mobile` (un bloc « Livraison et paiement » à deux sous-titres,
et un bloc « Cliente » séparé qui répétait les mêmes informations en une
seule liste) — sur téléphone, les deux restaient visibles à la fois : la
règle `.sb-info-grid { display: grid }`, plus bas dans `globals.css`,
avait la même spécificité que `.sb-only-desktop { display: none }` et,
déclarée après elle dans le fichier, l'emportait dans la cascade. Un
seul rendu, sans classe `.sb-only-*`, supprime la cause plutôt que de
corriger l'ordre des règles. Les Acomptes, qui avaient entre-temps été
isolés dans leur propre carte après Commentaire, reviennent avec ce
correctif dans la carte Livraison et paiement, comme avant cet essai.
Les huit autres pages à deux colonnes ont été vérifiées pour ce même
principe (informations de la cliente/du fournisseur avant le détail des
articles) : réception et fiche fournisseur l'appliquaient déjà, Nouvelle
commande affiche déjà le choix de la cliente avant les articles,
commande fournisseur n'a pas ce type de bloc (le fournisseur n'apparaît
qu'en sous-titre de l'en-tête), et la fiche client a ses propres
informations dans le volet de droite (avec le récapitulatif), pas dans
une carte à gauche — aucun changement nécessaire sur ces huit écrans.
Vérification plus large des écrans téléphone pour un doublon similaire :
confirmation/reçu (`Receipt.js`), formulaire de retour et bon de retour
PDF, commande fournisseur et son bon de commande PDF — chacun n'affiche
les informations de la cliente ou du fournisseur qu'une seule fois (les
versions imprimables sont des portails hors écran, dédiés au PDF, jamais
visibles en double de la carte à l'écran). Le nom de la boutique, en
haut à gauche sur téléphone (`.sb-brand`), peut désormais se tronquer
proprement avec des points de suspension plutôt que de risquer de
chevaucher la cloche/le mode/le menu ☰ à droite — ces trois icônes
gardent toujours leur place (`flex-shrink: 0`), c'est le nom qui cède.

**Commandes fournisseurs** : la pile de boutons de la fiche détail est
remplacée par un bouton « Actions » unique (même composant que le
détail d'une commande client) — Effectuer le paiement, Effectuer un
remboursement, Recevoir la marchandise en premier selon le statut, puis
« Historique des paiements et réceptions » (nouveau, voir ci-dessous),
Télécharger le PDF, et enfin Annuler la commande (ou Supprimer le
brouillon), séparé et en rouge. Mêmes règles d'accès par statut
qu'avant, protégé contre le double clic sur les actions qui écrivent en
base. Les blocs « Historique des paiements » et « Réceptions liées », en
bas de la fiche, sont retirés — remplacés par une page dédiée
`/achats/commandes/[id]/historique` (pas une fenêtre flottante), avec
trois filtres (Tout / Paiements / Réceptions) et une liste chronologique
unique : chaque paiement affiche date, mode, type, note et montant avec
l'étiquette « Paiement » ou « Remboursement » (toujours en positif),
chaque réception affiche son numéro, sa date, son nombre d'articles et
mène à sa fiche. Les lignes « Articles reçus / commandés » affichent
désormais une photo (46px), le nom, « quantité reçue / commandée ×
coût unitaire » et le total à droite sur téléphone (le tableau
ordinateur, à colonnes séparées, ne change pas) ; les frais annexes
restent une carte séparée du récapitulatif (déjà le cas) ; le
récapitulatif et les actions, placés en premier dans le DOM, précèdent
désormais les articles sur téléphone (épinglés en haut à droite sur
ordinateur comme avant).

## Logo Doka (marque de la plateforme)

Différent du logo de boutique (personnalisable par chaque commerçant dans
ses propres Paramètres, voir « Photos d'articles (et logo de la
boutique) » plus haut) : le logo Doka est la marque par défaut de la
plateforme elle-même, gérée par l'administratrice depuis une carte dédiée
en haut de l'espace Administration (`components/LogoPlatformUpload.js`,
même mécanisme d'upload que les autres images de l'app, stocké dans le
bucket `article-photos` déjà existant sous
`<business_id>/smartbiz-logo/`).

Un seul fichier envoyé déclenche deux choses :

- l'upload du logo, **fond blanc rendu transparent** (`parametres_globaux.logo_url`,
  voir plus bas) ;
- la génération, côté client via `<canvas>`, de trois variantes carrées
  **opaques**, depuis le fichier d'origine non traité (découpe centrée
  façon "cover", pas de bandes vides) : 192×192 et 512×512 pour le
  manifest PWA, 180×180 pour l'icône Apple (`icon_192_url`,
  `icon_512_url`, `icon_apple_180_url`) — restées opaques
  volontairement : une icône d'écran d'accueil transparente s'affiche
  avec un fond noir sur iOS, ce n'est donc pas souhaitable là. Le
  redimensionnement se fait depuis le fichier local
  (`URL.createObjectURL`, même origine) plutôt que depuis l'URL déjà
  hébergée sur Supabase Storage, pour ne jamais dépendre des en-têtes CORS
  du bucket lors du dessin sur canvas.

Les quatre URLs sont enregistrées immédiatement (pas de bouton
« Enregistrer » séparé) dès que les quatre uploads réussissent, pour que
le changement se répercute aussitôt pour tous les comptes.

**Où ce logo est utilisé automatiquement :**

- **Icône d'écran d'accueil (PWA)** : `app/manifest.js` (convention
  Next.js — servi dynamiquement à `/manifest.webmanifest`) lit
  `icon_192_url`/`icon_512_url` à chaque requête et les expose dans le
  manifest ; `app/layout.js` utilise `generateMetadata()` (async, remplace
  l'export statique `metadata`) pour ajouter `icon_apple_180_url` en
  `<link rel="apple-touch-icon">`. **Limite connue** : une icône déjà
  installée sur l'écran d'accueil d'un téléphone ne se met pas forcément à
  jour instantanément — c'est une limitation du cache PWA du système
  d'exploitation, pas de l'app (le prochain lancement/réinstallation la
  reprend).
- **En-tête de la page de connexion/inscription** (`app/login/page.js`) :
  remplace le texte « Doka » par défaut, uniquement pour les comptes
  qui n'ont pas encore leur propre logo de boutique personnalisé (celui-ci
  ne s'affiche qu'après connexion).
- **En-tête du site vitrine public** (`components/LandingPage.js`, voir
  « Site vitrine public » plus haut) : même composant `PlatformLogo.js`,
  même repli texte.
- **Pied de page « Propulsé par Doka » des reçus**
  (`components/Receipt.js`) : petite icône ajoutée devant le texte, dans
  l'aperçu écran et la version imprimée.

Chaque point de consommation lit `parametres_globaux` avec repli
silencieux en cas d'échec (aucune session au moment de la lecture pour la
page de connexion et le manifest — d'où la policy de lecture publique
introduite par la migration ci-dessous).

Un fond blanc visible autour du logo sur un fond sombre (site vitrine, ou
futur mode sombre général) viendrait du fichier envoyé lui-même (pixels
de fond opaques), jamais d'un style de l'app — `PlatformLogo.js` n'ajoute
aucun fond en CSS. Un simple `mix-blend-mode: multiply` en CSS ferait
disparaître un fond blanc mais écraserait aussi les couleurs de marque du
logo vers le noir sur un fond sombre (`multiply(couleur, fond_sombre) ≈
fond_sombre` pour toute couleur non blanche) : ce n'est donc pas la
solution retenue.

À la place, `lib/removeWhiteBackground.js` (`removeWhiteBackgroundToCanvas`,
partagée par les deux points ci-dessous) traite l'image au niveau des
pixels via `<canvas>` : tout pixel proche du blanc devient transparent
(une bande de transition entre deux seuils adoucit les bords anti-aliasés
du logo plutôt qu'une découpe nette et dentelée), tout pixel de couleur
(noir, orange de marque...) reste inchangé — un logo déjà transparent au
départ n'est pas affecté (le traitement ne réduit jamais l'opacité d'un
pixel qui n'est pas déjà proche du blanc). Le traitement se fait à deux
endroits :

- **À l'envoi** (`components/LogoPlatformUpload.js`) : le fichier local
  (`URL.createObjectURL`, toujours même origine, jamais de souci CORS) est
  traité avant l'upload — `parametres_globaux.logo_url` contient donc
  directement l'image déjà transparente.
- **À l'affichage** (`components/PlatformLogo.js`), en filet de
  sécurité : un logo déjà publié avant ce traitement (ou dont le fichier
  d'origine reste à fond blanc) est retraité à la volée depuis l'image
  distante déjà en ligne — sans avoir besoin de le renvoyer depuis
  Administration. `getImageData` peut cependant échouer sur une image
  chargée depuis une autre origine si le bucket Storage ne renvoie pas
  d'en-tête CORS permissif (contrairement à l'envoi, toujours une image
  locale) ; en cas d'échec, l'image d'origine reste affichée telle quelle,
  sans rien casser.

Nécessite `supabase-parametres-globaux-logo-migration.sql` (voir
Démarrage), à exécuter après `supabase-paiements-manuels-migration.sql`.

## Confirmation avant déconnexion

`components/ConfirmDialog.js` (habillage `.sb-modal-overlay`/`.sb-card`,
comme les modales Articles/Admin) s'affiche avant toute déconnexion —
« Oui, me déconnecter » appelle `signOut()`, « Annuler » ou un clic à
l'extérieur referme la modale sans rien faire. Un `window.confirm()`
natif aurait suffi côté logique (déjà utilisé pour les suppressions
Articles/Clients et l'annulation de commande), mais impose les libellés
de boutons du navigateur — une modale maison était nécessaire pour les
libellés demandés. Montée aux deux endroits où vit un bouton de
déconnexion : `Sidebar.js` (même bouton pour ordinateur et mobile, la
sidebar ne fait que se repositionner en CSS selon la largeur d'écran) et
les trois écrans de blocage d'un compte non actif (`PremierPaiement.js`,
`Reabonnement.js`, `CompteSuspendu.js`).

Sur mobile, avec le menu ☰ ouvert, cette modale doit s'afficher au-dessus
du panneau de navigation coulissant plutôt que derrière lui : `.sb-modal-overlay`
est passée en `z-index: 70`, au-dessus de `.sb-nav` (`z-index: 60` sous
860px). Le bouton « Déconnexion » de `Sidebar.js` referme aussi
explicitement le menu (`setMenuOpen(false)`) au moment où il ouvre la
confirmation, pour éviter que les deux restent visuellement superposés.

## Navigation mobile (menu hamburger)

En dessous de 860px de large (`components/Sidebar.js`, `app/globals.css`),
la sidebar bascule en barre horizontale réduite au logo/nom de boutique et
à un bouton hamburger ; la navigation elle-même devient un panneau
coulissant (`position: fixed`, translaté hors écran par défaut) ouvert par
ce bouton, avec un overlay assombri en fond. Se referme au clic sur
l'overlay, sur un lien de nav, ou sur le bouton (qui devient une croix une
fois ouvert). Au-dessus de 860px, aucun changement : la sidebar reste
affichée en permanence comme avant, le bouton hamburger et le panneau
restent masqués (`display: none` hors media query).

## Pages légales (CGU, Confidentialité, Mentions légales)

Trois pages publiques (`/cgu`, `/confidentialite`, `/mentions-legales`),
accessibles sans connexion — donc situées hors du groupe `(app)` (comme
`/login`), pas de gate d'abonnement. Chacune lit son fichier Markdown
source à la racine du dépôt (`doka-cgu.md`,
`doka-politique-confidentialite.md`, `doka-mentions-legales.md` — via
`fs.readFileSync` dans un Server Component, ces fichiers sont donc la
source de vérité : les éditer suffit, la page reprend le contenu au
prochain build) et le rend avec `react-markdown`
(`components/LegalDocument.js`). Deux ajustements au rendu :

- Les liens internes entre fichiers `.md` (ex. dans les mentions légales,
  un lien vers `doka-politique-confidentialite.md`) sont réécrits vers la
  route de l'app correspondante (`/confidentialite`) plutôt que de pointer
  vers un fichier `.md` inexistant en tant que route.
- Les blockquotes (`>`) ne sont jamais rendues : dans ces fichiers, elles
  servent à des notes internes adressées à l'éditrice du contenu (ex. « Note
  pour toi : tant que l'entreprise n'est pas immatriculée... » dans les
  mentions légales), jamais à du contenu destiné aux utilisateurs.

**⚠️ Contenu à finaliser avant mise en production** : les trois fichiers
sources contiennent des espaces réservés non complétés (`[à compléter]`,
adresse, numéro RCCM, e-mail de contact...), visibles tels quels sur les
pages tant qu'ils ne sont pas remplacés dans les fichiers `.md`.

**Accès** : liens en pied de page de `/login` (les trois, ouverts dans un
nouvel onglet pour ne pas perdre la saisie du formulaire en cours) et
carte dédiée dans Paramètres (`parametres.legalTitle`) pour un commerçant
déjà connecté. Un bouton « Retour » (`components/LegalBackLink.js`,
`router.back()`) permet de revenir à l'endroit d'origine, que ce soit
avant ou après connexion.

**Consentement à l'inscription** : une case à cocher obligatoire (« J'ai
lu et j'accepte les CGU et la Politique de Confidentialité », avec liens)
conditionne l'activation du bouton « Créer mon compte » — désactivé tant
qu'elle n'est pas cochée (`app/login/page.js`).

## Aide / Support

Page `/aide` (`app/(app)/aide/page.js`), accessible à tout commerçant —
entrée de sidebar entre Paramètres et Administration. Reste volontairement
simple : pas de formulaire de ticket, seulement deux moyens de contact.

- **WhatsApp** : numéro dédié (`parametres_globaux.support_telephone`),
  configuré dans une carte « Support » séparée de l'espace Administration
  — volontairement indépendant de `wave_telephone` (numéro Wave des
  paiements), les deux rôles n'ayant aucune raison de partager le même
  numéro. L'admin voit un avertissement tant que ce champ est vide. Le
  numéro est normalisé et le lien `wa.me` pré-rempli construits par
  `toWhatsAppNumber` (`lib/format.js`, extrait de `components/Receipt.js`
  où vivait la même logique pour le bouton d'envoi de confirmation de
  commande, maintenant partagée entre les deux). Si aucun numéro n'est
  configuré, le bouton est remplacé par une note invitant à utiliser
  l'e-mail à la place plutôt que de retomber silencieusement sur le
  numéro Wave.

  **Toujours du texte, jamais un nombre** : un numéro local commence par
  0 (ex. `0700000000`), un chiffre qu'une conversion en nombre supprime
  silencieusement. `wave_telephone`/`support_telephone` sont des colonnes
  `text` (garanti explicitement par
  `supabase-telephone-text-migration.sql`), les champs de saisie dans
  Administration sont des `<input type="tel">` (jamais `type="number"`),
  et l'enregistrement ne fait qu'un `.trim()` — jamais `Number(...)`.
  `toWhatsAppNumber` convertit aussi son entrée via `String(tel ?? "")`
  avant de retirer les caractères non numériques, par sécurité si une
  valeur non textuelle lui parvenait malgré tout. Depuis la réforme de
  numérotation ivoirienne à 10 chiffres (2021), le 0 initial fait partie
  du numéro et n'est jamais retiré : la fonction se contente de préfixer
  l'indicatif pays 225 devant les chiffres complets (ex. `0710685710` →
  `2250710685710`).
- **E-mail** : adresse fixe `contact@doka.ci`, bouton `mailto:` en repli.

## Visite guidée

`components/OnboardingTour.js` — un coachmark (anneau lumineux posé sur
l'élément visé + bulle d'explication à côté), pas une bibliothèque tierce :
5 étapes fixes définies directement dans le composant (`STEPS`, seul
consommateur — voir la convention déjà suivie par `NAV_ITEMS` dans
`components/Sidebar.js`), chacune ciblant un sélecteur CSS (`.sb-grid-stats`
pour l'accueil, `#sb-tour-articles`/`#sb-tour-clients`/`#sb-tour-nouvelle`/
`#sb-tour-aide` posés sur les liens correspondants dans `Sidebar.js`).
Boutons **Suivant** / **Passer** (dernière étape : **Terminer**), compteur
d'étape, jamais de bouton « Précédent » — un aller simple, volontairement
minimal.

**Toutes les étapes visent des éléments déjà présents sur le Dashboard/la
barre de navigation** — jamais de changement de page pendant la visite
(rester sur `/dashboard` du début à la fin), pour un flux simple et
prévisible plutôt que d'orchestrer une navigation entre plusieurs pages en
plein milieu d'un tutoriel. Les étapes « Stock »/« Clients »/« Nouvelle
commande » pointent donc vers l'entrée de navigation correspondante (le
texte de la bulle nomme explicitement le bouton à trouver une fois sur
place, ex. « Nouvel article »), pas vers ce bouton lui-même.

**Positionnement** : `getBoundingClientRect()` sur la cible à chaque étape
(recalculé au redimensionnement et au défilement), bulle placée à droite
si la place le permet, sinon en dessous, sinon au-dessus, toujours ramenée
dans le viewport en dernier recours — calcul maison plutôt qu'une
dépendance de positionnement (popper/floating-ui) pour ce seul besoin
ponctuel. Cible introuvable ou hors du viewport (ex. menu mobile replié
sous 860px, `.sb-nav` alors translaté hors écran — voir « Navigation
mobile ») : bulle centrée, sans anneau, plutôt que positionnée sur un
rectangle vide ou hors écran.

**Déclenchement automatique une seule fois** : `businesses.visite_guidee_vue`
(`supabase-visite-guidee-migration.sql`, `boolean not null default false`)
— le Dashboard (`app/(app)/dashboard/page.js`) l'ouvre dès que les données
sont chargées si cette colonne vaut encore `false`, jamais pour un compte
admin (`business.is_admin`). Se ferme en la passant à `true` (`supabase
.from("businesses").update(...)`, puis `setBusiness` pour répercuter le
changement sans recharger la boutique) — que la visite ait été terminée ou
passée : les deux comptent comme « vue », aucune raison de la
réafficher au prochain login juste parce qu'elle a été passée.

**Bug corrigé — la visite se réaffichait à chaque connexion malgré ce
mécanisme** : le GRANT UPDATE sur `businesses` est restreint colonne par
colonne pour `authenticated` (`revoke ... ; grant update (name, ...)`,
voir `supabase-businesses-colonnes-restreintes-migration.sql`), et
`visite_guidee_vue` n'y figurait pas à la création de la migration —
l'update ci-dessus échouait donc silencieusement (erreur de privilège
Postgres, jamais loguée avant correctif) sur *tout* compte, à chaque
visite du Dashboard, indépendamment de tout réabonnement.
`supabase-visite-guidee-migration.sql` ajoute maintenant
`grant update (visite_guidee_vue) on businesses to authenticated;` (sûr :
aucune implication de sécurité, contrairement à `subscription_status`/
`is_admin` volontairement hors de ce GRANT) et l'échec, s'il devait se
reproduire pour une autre raison, est désormais logué
(`console.error`) plutôt que silencieux. Root cause et correctif vérifiés
en reproduisant la structure GRANT/RLS réelle sur un Postgres local
(échec confirmé avant correctif, succès après, `visite_guidee_vue` bien
inchangée par une mise à jour de `subscription_status` simulant
`admin_mark_subscription_paid`).

**Relance manuelle** : bouton « Revoir la visite guidée » sur la page Aide
(masqué pour un compte admin, comme la visite elle-même), qui redirige vers
`/dashboard?tour=1`. Ce paramètre d'URL force l'ouverture indépendamment de
`visite_guidee_vue` — et à la fermeture, ne repasse jamais cette colonne à
`false` : revoir la visite ne doit pas la refaire apparaître automatiquement
au login suivant.

## Structure

```
app/
  layout.js               root layout (police, AuthProvider)
  page.js                 site vitrine public (components/LandingPage.js) si non connecté, sinon redirection vers /dashboard
  login/page.js            inscription / connexion
  feuille-de-route/page.js roadmap publique par phases (voir « Site vitrine public »)
  cgu/, confidentialite/, mentions-legales/   pages légales publiques
  (app)/layout.js          shell protégé : auth + gate d'abonnement + sidebar
  (app)/dashboard/         tableau de bord
  (app)/nouvelle/          nouvelle commande
  (app)/commandes/         historique des commandes
  (app)/tresorerie/        évolution du CA et de la marge dans le temps
  (app)/statistiques/      produits les plus vendus (voir « Statistiques des produits les plus vendus »)
  (app)/articles/          stock / articles / catégories / réappro
  (app)/clients/           clients
  (app)/catalogue/         catalogue partageable (WhatsApp / impression)
  (app)/parametres/        boutique, thème, zones de livraison, notifications, formule
  (app)/parametres/formule/   changement de formule (liste → détail → paiement)
  (app)/aide/              support (WhatsApp / e-mail)
  (app)/admin/             espace Administration (visible si is_admin, portée limitée à l'abonnement)
  (app)/admin/commercants/[id]/   page de détail d'un commerçant (justificatif, actions)
  (app)/admin/paiements/   liste dédiée des paiements en attente (accès permanent, bouton + badge sur /admin)
  api/push-admin-paiement/    route serveur : notification push (web-push), appelée depuis Supabase (pg_net) à la soumission d'un justificatif
  api/admin/push-paiement-valide/   route serveur : notification push au commerçant, appelée par le client admin juste après avoir marqué un paiement payé
  api/cron/expiration-reminders/   route serveur : rappel d'abonnement qui expire, e-mail + notification push (Vercel Cron)
  api/cron/rapport-hebdo/     route serveur : annonce (cloche + notification push, message générique) que le rapport hebdomadaire est prêt, renvoie vers /tresorerie?periode=semaine (Vercel Cron, voir « Rapport hebdomadaire (annonce vers Trésorerie) »)
components/
  Sidebar.js, Receipt.js, ImageUploadField.js, PlanGrid.js,
  FormuleEtPaiement.js, PremierPaiement.js, Reabonnement.js, CompteSuspendu.js,
  PaiementAbonnement.js   flux de paiement Wave (montant, QR/tél., upload, historique)
  FloatingBlobs.js, PlatformLogo.js   fond animé + logo partagés par les écrans d'entrée (voir « Fond animé des écrans d'entrée »)
  LandingPage.js           site vitrine public (voir « Site vitrine public » ci-dessous)
  LandingNav.js, LandingFooter.js   en-tête/pied de page du site vitrine, partagés par LandingPage.js et app/feuille-de-route/page.js
  ModuleMockup.js, Reveal.js, Counter.js   maquettes de module, révélation au défilement, compteurs animés (site vitrine)
  DeviceComposition.js, FooterSupport.js   composition ordinateur/téléphone du héros, support WhatsApp/e-mail du pied de page (site vitrine)
lib/
  supabaseClient.js        client Supabase (browser)
  AuthProvider.js          contexte auth + création automatique de la ligne business
  push.js                  activation des notifications push (voir « Notifications push (Web Push) »)
  roadmap.js               contenu de la feuille de route publique (voir « Site vitrine public »)
  constants.js, format.js
  i18n/                    dictionnaires fr.js / en.js + t() (voir « Langue » ci-dessus)
public/
  sw.js                    service worker minimal (notifications push uniquement, pas de cache offline)
```

## Suppression complète d'un compte de test

`supprimer-compte-test.sql` (racine du dépôt) — supprime intégralement une
boutique de test et toutes ses données liées (commande_lignes, commandes,
reappros, articles, clients, categories, zones_livraison,
paiements_abonnement, notifications, push_subscriptions, puis la ligne
businesses elle-même), dans l'ordre requis par les contraintes de clé
étrangère. Différent des fichiers `supabase-*-migration.sql` : ce n'est
**pas une migration de schéma rejouable**, mais un utilitaire destructif à
paramétrer (UUID de la boutique) et exécuter manuellement dans l'éditeur
SQL Supabase — voir les instructions et avertissements en tête du
fichier.

Comme toutes les tables listées référencent déjà `businesses(id) on
delete cascade`, supprimer directement la ligne `businesses` suffirait
techniquement à tout effacer en cascade — ce script fait néanmoins la
suppression explicitement, table par table, pour rester auditable
(affiche le nombre de lignes supprimées à chaque étape) plutôt que de
dépendre silencieusement du comportement de cascade.

Ne supprime jamais `auth.users` (aucune contrainte dans ce sens) : le
fichier explique en fin de script comment supprimer le compte de
connexion séparément si besoin (Dashboard Supabase, jamais un `DELETE`
SQL manuel sur cette table gérée par Supabase Auth).

## Suppression d'un commerçant depuis l'Administration

Alternative au script SQL ci-dessus, directement utilisable en production :
sur la page de détail d'un commerçant (`/admin/commercants/[id]`), un bouton
« Supprimer définitivement » (masqué sur son propre compte) ouvre une
confirmation à double niveau — avertissement explicite sur l'irréversibilité
puis saisie exacte du nom de la boutique pour activer le bouton final — avant
de déclencher la suppression complète : boutique, toutes ses données liées
et le compte `auth.users` correspondant.

Implémentation en deux temps :

- `app/(app)/admin/commercants/[id]/page.js` : bouton + modal de
  confirmation (état local, pas de nouvelle policy RLS requise), appelle la
  route ci-dessous avec le jeton de session courant puis redirige vers
  `/admin` une fois la suppression confirmée par le serveur.
- `app/api/admin/supprimer-commercant/route.js` : route serveur (et non une
  fonction RPC comme `admin_mark_subscription_paid`/`admin_reject_payment`/
  `admin_set_is_admin`) car la suppression du compte de connexion exige
  l'API Admin de Supabase Auth (`supabase.auth.admin.deleteUser`), inaccessible
  depuis une fonction SQL, et qu'un `DELETE` SQL manuel sur `auth.users` est
  déconseillé par Supabase. Vérifie l'identité de l'appelant puis son statut
  admin via la même fonction `is_admin_user()` que le reste de
  l'application (aucune logique de sécurité dupliquée), refuse
  l'auto-suppression, puis utilise la clé `service_role` (jamais exposée au
  client, même pattern que `app/api/push-admin-paiement` et
  `app/api/cron/expiration-reminders`) pour supprimer le compte
  `auth.users` du commerçant ciblé. Toutes les tables métier référençant
  déjà `businesses(id) on delete cascade`, et `businesses.owner_id`
  référençant `auth.users(id) on delete cascade`, cette unique suppression
  entraîne en cascade, dans une seule transaction Postgres, l'effacement de
  la boutique et de toutes ses données liées — sans réimplémenter en JS la
  suppression table par table du script SQL. Si le compte `auth.users`
  n'existe déjà plus (boutique orpheline), la route supprime directement la
  ligne `businesses` en repli.

## Boutique en ligne (module expérimental, connexion à un site e-commerce)

Module expérimental réservé pour l'instant aux comptes admin, qui connecte
Doka à un site e-commerce externe (vitrine, description détaillée, photos
supplémentaires, promotions). Documentation complète du contrat d'échange
(authentification, endpoints, formats, codes d'erreur, webhook sortant,
procédure de mise en route) : [`docs/boutique-en-ligne-api.md`](docs/boutique-en-ligne-api.md).

Principe : Doka reste la référence pour la marchandise (articles,
réceptions, inventaire, stock, prix de vente, photo principale) ; le site
gère la vitrine. Rien de saisi sur le site ne modifie jamais un article
Doka. À chaque changement utile d'un article proposé en ligne, Doka
l'envoie au site (webhook `pg_net`, jamais bloquant pour l'opération
Doka d'origine). Chaque commande passée sur le site crée une commande
Doka `en_attente` (stock réservé) ; le site envoie ensuite `livree` ou
`annulee` — ces commandes restent en lecture seule dans Doka (des triggers
de verrouillage bloquent toute autre écriture sur leur statut ou leurs
lignes, même en direct dans la base).

Activation : `businesses.module_boutique_en_ligne_actif`, même schéma que
`module_achats_actif` — jamais modifiable par le commerçant, uniquement
par un administrateur depuis `/admin/commercants/[id]` (bouton « Activer/
Désactiver la Boutique en ligne »), via la fonction `admin_set_module_
boutique_en_ligne_actif(p_business_id, p_actif)`. Tant que le module est
inactif pour une boutique : aucun écran, bouton ou appel réseau
supplémentaire côté commerçant, et l'API `/api/boutique/v1/*` répond
`403 module_inactif`. Le code ne mentionne jamais un site en particulier
("Boutique en ligne" générique), pour pouvoir proposer ce module à
d'autres commerçants plus tard.

Migration : `supabase-boutique-en-ligne-migration.sql`. Ajoute
`articles.propose_en_ligne`, `commandes.source`/`reference_externe`
(valeurs `'doka'`/`'boutique_en_ligne'`, idempotence par référence externe
unique par boutique), la table `boutique_en_ligne_connexions` (RLS activée
sans aucune policy — illisible même par le propriétaire de la boutique,
accessible uniquement via les fonctions `security definer` ci-dessous ou
`service_role`), les fonctions `boutique_en_ligne_etat/enregistrer_url/
generer_cle/tout_renvoyer` (clé `"doka_bl_" + 48 caractères hexa`,
affichée en clair une seule fois, seul `cle_apercu` restant consultable
ensuite), les triggers d'envoi Doka → site, les triggers de verrouillage
des commandes `boutique_en_ligne`, et les deux RPC réservées à
`service_role` (jamais accordées à `authenticated`) `boutique_creer_
commande`/`boutique_changer_statut`, appelées uniquement depuis les routes
serveur `app/api/boutique/v1/*` après vérification de la clé d'API de la
boutique. Testée de façon exhaustive sur une instance PostgreSQL locale
rejouant l'intégralité de l'historique des migrations (21 scénarios :
activation/désactivation du module, création idempotente de commande,
articles inconnus/non proposés, livraison avec stock insuffisant,
annulation, verrouillage direct des commandes `boutique_en_ligne`...).

Interface (visible uniquement si le module est actif) : case « Proposer
cet article sur la boutique en ligne » sur la fiche article et à la
création ; section « Boutique en ligne » dans Paramètres (adresse du
site, génération/régénération de la clé, test de connexion, renvoi complet
des articles, statistiques de synchronisation) ; badge et filtre
« Boutique en ligne » sur la liste des commandes ; encart informatif et
boutons d'action masqués sur le détail d'une commande issue du site.

**Note pour la mise en production réelle** : la migration suppose que
l'extension `pgcrypto` est installée dans le schéma `extensions`
(convention par défaut d'un projet Supabase) pour générer la clé de
connexion — à vérifier/adapter si l'environnement cible diffère. Le test
de bout en bout avec un vrai site e-commerce n'a pas pu être effectué dans
cet environnement de développement (sandbox sans accès réseau vers un
site externe) ; seule l'intégration côté Doka a été vérifiée.

## Retour d'articles livrés

Permet de retourner un ou plusieurs articles d'une commande déjà **livrée**,
sans jamais réécrire le passé comptable déjà affiché (Trésorerie, historique
client, rapports des périodes antérieures).

**Accès** : bouton « Retour » (`app/(app)/commandes/[id]/page.js`), à
l'emplacement du bouton « Livré » dans `.sb-detail-actions` — les deux ne
s'affichent jamais ensemble (une commande est soit en attente de livraison,
soit déjà livrée). N'apparaît que si la commande est livrée **et** qu'il lui
reste au moins un article retournable (`lib/retours.js`,
`quantiteRetournable()`) ; masqué pour une commande `source =
'boutique_en_ligne'`, par le même principe que Livré/Modifier/Annuler déjà
masqués pour ces commandes-là (gérées depuis le site, voir la section
Boutique en ligne plus haut) — un remboursement de ce type se coordonnerait
autrement avec un système que Doka ne contrôle pas.

**Formulaire de retour** (`app/(app)/commandes/[id]/retour/page.js`) :
reprend la présentation de la commande (en-tête client/livraison/paiement,
tableau des articles avec photo/nom/prix unitaire/quantité livrée/
sous-total), avec deux colonnes supplémentaires (quantité déjà retournée,
quantité encore retournable) et un bouton « Retour » par ligne — remplacé
par la mention « Retourné » une fois la ligne épuisée, absent pour un
article offert (cadeau, jamais retournable). Clique sur « Retour » : une
fenêtre demande la quantité si plus d'une unité est retournable, sinon
passage direct à la confirmation (article, quantité, prix unitaire figé,
montant à rembourser non modifiable, mode de remboursement présélectionné
selon le paiement d'origine, motif facultatif) — bouton désactivé dès le
premier clic. Plusieurs retours successifs restent possibles sur la même
commande sans quitter la page.

**Migration** : `supabase-retours-migration.sql`. Tables `retours`/
`retour_lignes` (une seule ligne par retour dans cette version, structure
prête pour plusieurs), numérotation `RET-0001` (même mécanisme que
`ART-xxxx`/`REC-xxxx`), RLS identique aux autres tables métier, et un
verrouillage total — INSERT compris, pas seulement UPDATE/DELETE comme pour
les réceptions — puisqu'un retour n'a ici aucun état brouillon : la seule
voie légitime de création est `enregistrer_retour()` (SECURITY DEFINER),
seule à distinguer un appel direct (`current_user = 'authenticated'`,
refusé) d'une écriture interne. Cette fonction, en une seule transaction
(verrou de ligne sur `commande_lignes` pour empêcher deux retours
simultanés sur la même ligne) : refuse une commande non livrée, un article
offert, ou une quantité dépassant le retournable ; restaure le stock réel
**sans** recalculer le coût moyen pondéré (même principe que
`annuler_reception()`, qui restaure sans recalcul) — un article désactivé
reste retournable, cette fonction ne touche jamais `articles.actif` ;
conserve le statut `livree` de la commande. Testée intégralement sur une
instance PostgreSQL locale (stub ciblé sur le cœur
businesses/commandes/commande_lignes/articles, cette migration n'en
dépendant pas davantage) : 15 scénarios couvrant chaque test demandé.

**Comptabilité, sans réécrire le passé** : `retours.montant`/`retours.marge`
sont des totaux figés à l'enregistrement (même dénormalisation que
`commandes.ca`/`commandes.marge`), datés par `retours.created_at` — jamais
la date de la commande d'origine. Trésorerie (`app/(app)/tresorerie/page.js`,
`appliquerRetours()`) impute donc chaque retour sur **sa propre** période
(mois/semaine/jour), en diminuant le CA et la marge de cette période précise
et en cumulant à part une ligne « Retours » (sortie, carte dédiée + colonne
du tableau + export Excel + PDF) — les périodes déjà affichées avant ce
retour restent inchangées tant qu'aucun nouveau retour n'y est inscrit.
Détail de la commande : badge « Retour partiel »/« Retour total »
(`lib/retours.js`, `statutRetourCommande()`, ignore les lignes offertes) et
liste des retours déjà effectués (numéro, date, article, quantité, montant,
mode) ; même badge repris dans la liste des commandes
(`app/(app)/commandes/page.js`) pour rester identifiable sans ouvrir le
détail.

**Bon de retour imprimable** : PDF A4 avec aperçu avant impression
(`components/PrintPreviewModal.js`, `lib/pdfExport.js`), ouvert
automatiquement après confirmation — même principe que
`app/(app)/achats/[id]/page.js` (classes `.sb-retour-print-*`, fond blanc et
textes foncés fixes quel que soit le thème, comme tous les documents de ce
type).

## Formulaires en pages complètes (plus de fenêtres flottantes)

Toute fenêtre flottante (modale, popup, feuille du bas) contenant un
**formulaire** — un ou plusieurs champs de saisie, une liste de choix, un
sélecteur d'article — a été remplacée par une page complète dédiée : en-tête
avec lien de retour + titre (`components/FormPageHeader.js`), champs pleine
largeur, bouton d'action principal en bas. Validation : retour automatique à
l'écran d'origine avec les données à jour (simple `router.push()`, comme
`app/(app)/commandes/[id]/retour/page.js` le faisait déjà). Retour/Annuler :
rien n'est enregistré ; si le formulaire contient une saisie non vide, une
confirmation (`common.quitterSansEnregistrerConfirm`) prévient avant de
quitter — jamais sur le bouton natif de retour du navigateur/téléphone,
seulement sur le lien de retour propre à la page. Logique métier, double-clic
et contrôles de validation strictement identiques à l'ancienne modale dans
chaque cas ; seule la présentation change.

Pages créées : `achats/commandes/[id]/ligne/nouvelle`,
`achats/commandes/[id]/paiement`, `achats/commandes/[id]/remboursement`,
`achats/fournisseurs/nouveau`, `achats/fournisseurs/[id]/modifier`,
`achats/[id]/ligne/nouvelle`, `articles/nouveau`, `articles/[id]/modifier`,
`articles/[id]/reapprovisionner`, `inventaire/nouvelle`,
`tresorerie/caisse/initialiser`, `tresorerie/caisse/geste/[type]` (apport,
prélèvement, dîme — une seule page paramétrée), `clients/[id]/modifier`,
`commandes/[id]/acompte`, `commandes/[id]/modifier`,
`admin/commercants/[id]/rejeter`, `admin/commercants/[id]/supprimer`.

**Restent inchangées, volontairement** : les confirmations simples sans
aucun champ (`components/ConfirmDialog.js` : déconnexion, désactivation
d'article/client/fournisseur, régénération de clé API, avertissement de
stock modifié en inventaire) ; les aperçus avant impression
(`components/PrintPreviewModal.js`) ; la réception pré-remplie depuis une
commande fournisseur (« Réceptionner », déjà une page complète avant ce
changement — seules les fenêtres ouvertes par-dessus elle étaient
concernées) ; les deux micro-modales de `app/(app)/commandes/[id]/retour/
page.js` (déjà une page dédiée elle-même, même principe que
« Réceptionner ») ; la saisie des quantités comptées et des ajustements en
inventaire, qui sont déjà des champs en ligne dans un tableau, jamais des
fenêtres flottantes ; les formulaires déjà inline sur une page (nouveau
client, nouvelle commande...), qui n'étaient pas des fenêtres flottantes au
sens de cette règle.

Deux cas limites assumés : la confirmation de suppression définitive d'un
commerçant (`admin/commercants/[id]/supprimer`) comportait déjà une saisie
(retaper le nom de la boutique) servant uniquement à sécuriser une action
irréversible, jamais à saisir une donnée métier — convertie en page complète
par application littérale de la règle (présence d'un champ), même si son
rôle reste celui d'une double confirmation.

## Mise en page commune sur ordinateur (colonne centrée)

Pour éviter qu'une page se colle à gauche d'un grand écran ou s'étire sur
toute sa largeur, chaque page porte désormais une classe de colonne centrée
(`app/globals.css`) appliquée à son conteneur racine — sans effet sur
mobile/tablette, où ces `max-width` ne contraignent jamais rien en deçà de
leur seuil :
- `.sb-page-form` (640px) : formulaires simples (ajout d'une ligne,
  paiement, remboursement, création/modification d'une fiche...).
- `.sb-page-form-lg` (760px) : formulaires avec un tableau de lignes
  (modification d'une commande).
- `.sb-page-detail` (960px) : fiches de détail (article, client,
  fournisseur, inventaire, commerçant) et les pages d'accueil à cartes de
  choix (Stock, Achats et approvisionnement), le formulaire de retour
  (table large, pas de volet latéral).
- `.sb-page-wide` (1180px) : listes et tableaux de bord (tableau de bord,
  commandes, clients, articles, réceptions, commandes fournisseurs,
  fournisseurs, catalogue, trésorerie, caisse, inventaire, administration,
  statistiques), ainsi que les pages à 2 colonnes ci-dessous (Nouvelle
  commande, détail d'une commande, d'une commande fournisseur, d'une
  réception).

En-tête (`FormPageHeader` ou le `sb-back-link`/`sb-h1`/`sb-sub` manuel) et
carte(s) de contenu partagent toujours la même classe de page pour rester
alignés sur une seule colonne. Le bouton d'action principal d'un formulaire
porte la classe `.sb-form-submit` : pleine largeur de sa carte sur mobile
(inchangé), largeur confortable mais non étirée (`min-width: 240px`, centré)
à partir de 640px de large — remplace les boutons avec
`style={{ width: "100%" }}` posés directement sur de grands écrans. La page
`/parametres/formule` garde sa mise en page dédiée (`.sb-formule-inner`,
déjà centrée à 860px) et n'a pas été touchée.

## Mise en page en 2 colonnes (ordinateur ≥1024px)

Sur les pages où un volet récapitulatif apporte quelque chose (Nouvelle
commande, détail d'une commande, d'une commande fournisseur, d'une
réception), le contenu principal et ce volet vivent désormais côte à côte
à partir de 1024px de large (`.sb-split` dans `app/globals.css`) — en
dessous, `.sb-split` reste un simple bloc (`display: block`) et l'ordre
d'affichage mobile/tablette ne change pas du tout.

Deux façons de placer un élément dans la bonne colonne, choisies selon que
le volet doit ou non rester fixe pendant le défilement :
- `.sb-split-col-1`/`.sb-split-col-2` posent un élément dans la colonne 1
  ou 2 (`grid-column`) sans le rendre fixe — utilisé sur le détail d'une
  commande (articles/historique à gauche, résumé/acomptes/actions à
  droite), où rien n'a besoin de rester visible au défilement.
- `.sb-split-aside` fait la même chose et ajoute `position: sticky` — un
  seul volet qui défile fixe, jamais chaque carte séparément (qui se
  chevaucheraient sinon). Utilisé pour le résumé de Nouvelle commande, et
  pour le récapitulatif + actions + paiements d'une commande
  fournisseur/réception.

Dans tous les cas, le DOM garde l'ordre d'aujourd'hui (aucune carte
déplacée dans le code) : seul l'auto-placement CSS Grid range chaque
`grid-column` indépendamment de l'ordre d'apparition, ce qui a été vérifié
avec Playwright avant d'adopter cette approche — c'est ce qui permet au
mobile/tablette de rester identique sans dupliquer le moindre contenu.

Nouvelle commande va plus loin : son volet (`.sb-recap-enrichi`, affiché
uniquement à partir de 1024px) ajoute la cliente choisie, la liste des
articles/cadeaux (miniature, nom tronqué au milieu, quantité, prix — les
mêmes informations que les tableaux de saisie, jamais recalculées
séparément) et, avec un acompte, l'acompte et le reste à payer — un pur
affichage dérivé des variables déjà calculées par la page (`totalCa`,
`acompteMontant`), jamais un second calcul des totaux. En dessous de
1024px, la carte Résumé reste exactement celle d'aujourd'hui (totaux +
bouton), sans la liste d'articles ni la cliente.

Le titre « Cadeaux offerts » n'a plus l'emoji 🎁 : remplacé par l'icône
`Gift` (lucide-react), déjà utilisée sur le bouton « Offrir ».

`CaisseSection` (4 cartes-chiffres) et le tableau de bord Revenus de
l'Administration (4 cartes) utilisent désormais `.sb-grid-stats-4`, qui ne
force 4 colonnes qu'à partir de 1024px — la grille à 4 cartes de
`CaisseSection` tombait auparavant dans les 3 colonnes par défaut de
`.sb-grid-stats`, et le style en ligne de l'Administration forçait 4
colonnes même sur téléphone (corrigé au passage). Le tableau de bord
(`/dashboard`) garde ses 3 cartes-chiffres telles quelles : il n'affiche
que 3 indicateurs réels (CA, marge, clientes), une 4ᵉ colonne resterait
vide sans ajouter de donnée inventée.

## Limitations connues / suite

- **Sécurité RLS à durcir avant la mise en prod payante** : la policy
  `businesses for all using (owner_id = auth.uid())` du schéma autorise un
  commerçant à modifier n'importe quelle colonne de sa propre ligne, y
  compris `subscription_status`, `subscription_expires_at` (donc,
  potentiellement, à se prolonger un essai/abonnement indéfiniment) **et
  `is_admin`** (donc, potentiellement, à s'auto-attribuer les droits admin
  et accéder à `/admin` — les données des autres commerçants restent
  cependant protégées tant que le compte n'est pas physiquement compromis,
  puisque cette policy ne donne accès qu'à sa propre ligne). Tant que le
  paiement CinetPay n'est pas branché (qui devra passer par une clé
  `service_role` côté serveur, jamais exposée au client), il est recommandé
  de restreindre l'`UPDATE` de cette table aux colonnes non liées à la
  facturation/aux droits admin (ex. policy dédiée ou colonnes gérées
  uniquement via une fonction serveur).
- **Photo d'article et logo de la boutique** : upload réel vers Supabase
  Storage (voir section dédiée ci-dessus).
- Remplacer une photo (ou repasser sur « Sans catégorie » côté image, ou
  changer le logo ou le QR Wave) ne supprime pas l'ancien fichier du
  bucket, et chaque justificatif de paiement envoyé y reste indéfiniment
  (aucune suppression automatique après vérification) — nettoyage à
  prévoir plus tard si le volume de fichiers orphelins devient significatif.
- **Numérotation des commandes** (`next_numero`) et mise à jour du stock
  (au passage « Livré ») ne sont pas transactionnelles (plusieurs appels
  Supabase séquentiels) — rare collision possible en cas d'usage concurrent
  intense. À terme, une fonction RPC Postgres (transaction unique)
  sécuriserait ce flux.
- **Stock théorique sur-engagé** : rien n'empêche plusieurs commandes en
  attente de couvrir ensemble plus que le stock réel d'un article (chacune
  est seulement plafonnée par le stock réel au moment de sa propre
  création) — c'est justement ce que la colonne « Stock théorique » et son
  badge « Totalement commandé » signalent, à charge pour le commerçant
  d'arbitrer laquelle honorer en premier au moment de livrer.
- **Paiement CinetPay** (prélèvement en ligne automatisé) n'est pas encore
  branché, conformément à `smartbiz-backend-roadmap.md` — le paiement
  manuel Wave vérifié (voir section dédiée) fait le pont en attendant.
  **Resend** n'est branché que pour la notification admin de nouveau
  justificatif ; la confirmation de commande par e-mail
  (`businesses.confirmation_email`) reste à faire — le rapport
  hebdomadaire, lui, ne passe plus par e-mail (voir « Rapport
  hebdomadaire enrichi »). Si cette confirmation de commande est
  construite un jour, utiliser directement `businesses.email` (l'adresse
  de connexion, déjà celle utilisée par le rappel d'expiration — voir
  `generer_notifications_expiration()`) plutôt que
  `businesses.notif_email` : la carte Paramètres qui permettait de saisir
  une adresse de réception séparée a été retirée (redondante avec
  « Notification push », voir plus haut), donc plus aucune UI ne renseigne
  `notif_email` — s'appuyer dessus enverrait cette confirmation à une
  adresse que le commerçant n'a plus aucun moyen de configurer.
- Le prix de départ de l'abonnement (5 000 FCFA/mois) est une valeur
  indicative, modifiable à tout moment depuis Paramètres → Paiement Wave.
