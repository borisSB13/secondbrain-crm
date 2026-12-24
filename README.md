# SecondBrain CRM

Reconstruction du CRM de prospection SecondBrain (jusqu'ici une page HTML) en application web hébergée sur Azure :
Next.js (frontend + API), PostgreSQL (Prisma), Azure Functions pour les jobs, intégrations Notion / Gmail / Granola / FullEnrich, IA via Microsoft Foundry.

Interface en français ; code, tables et colonnes en anglais.

## État d'avancement

| Étape | Contenu | État |
|---|---|---|
| (a) | Monorepo, schéma de base, script d'import, tests | livré |
| (b) | Écrans Comptes / Contacts / Interactions | livré |
| (c) | Cold call + Events | livré |
| (d) | Couche IA (`lib/ai/`) | livré |
| (e) | Intégrations (Google, Notion, Granola, FullEnrich) | **livré** côté code : authentification Google (client OAuth à créer, voir « Mise en place »), Granola automatique (webhook + synchro à l'usage), FullEnrich |
| (f) | Infra Bicep + CI/CD GitHub Actions | **livré en avance, à valider** (voir « Déploiement Azure ») |

## Structure

```
apps/web/             Next.js 16 (App Router, TypeScript, Tailwind) : frontend + API
packages/db/          schéma Prisma, migrations, client (@sbcrm/db)
packages/core/        règles métier pures et testables (@sbcrm/core) : alias, clés d'évènement, key people, dernier contact
scripts/              import-export.ts (import de l'export JSON) + helpers
tests/                vitest : unitaires, import sur fixture, import sur l'export réel
docker-compose.yml    Postgres + Azurite pour le dev
```

## Démarrer en local

```bash
npm install
docker compose up -d
cp .env.example .env            # DATABASE_URL=postgresql://sbcrm:sbcrm@localhost:5432/sbcrm
npm run db:migrate              # applique les migrations
npm run db:generate             # génère le client Prisma
npm run import -- chemin/vers/secondbrain-crm-export-AAAA-MM-JJ.json --users BL=boris@sbrain.io,PM=paul@sbrain.io
npm run dev
```

Sans Docker, n'importe quel Postgres 16 fait l'affaire : il suffit d'ajuster `DATABASE_URL`.

## Import de l'export JSON

`scripts/import-export.ts` charge un export `sbcrm-export` v2 dans la base.

- **Une transaction** : à la fin, les lignes en base sont comparées à `counts`. En cas d'écart, tout est annulé et la commande sort en erreur.
- **Idempotent** : upsert par identifiant. Relancer sur le même fichier ne crée rien en double. Les tables enfants (participants, inscriptions, listes d'appel, suivi d'évènement) sont réécrites pour les entités importées.
- **Alias appliqués à l'import** (`settings.alias`) : statuts, catégories de poste, canaux, évènements. Un alias vers `""` retire la valeur. Les chaînes d'alias sont suivies.
- **Clés d'évènement** : l'ancienne app indexe `evm`, `evf` et `evs` par un hash (`evKey`, djb2 base 36) de l'identifiant d'évènement. L'import recalcule ces clés, y compris pour les anciens noms remplacés par alias, et les rattache à la table `events` (`legacy_key`). Une clé irrésoluble est conservée dans `extra.evm_unmapped` / `extra.evs_unmapped`.
- **Participants multiples** : `c` (principal) + `cc` → `interaction_participants`. Une réunion = une interaction.
- **Orphelins** : une référence vers un compte ou contact qui n'existe plus dans l'export (ex. compte fusionné) est ignorée, comptée à part et affichée. Le contrôle exige `en base + orphelins = attendu`.
- **Dates invalides** (ex. `2025-09-31`) : ramenées au dernier jour du mois, valeur d'origine dans `extra.dt_raw`, avertissement affiché.
- **Champs hors dictionnaire** : conservés dans la colonne `extra` (jsonb) de la table concernée.
- **Photos** (`eventDocs` avec `img`) : importées dans `event_photos` pour compatibilité avec l'ancien export, mais plus affichées (la partie photos de l'écran Events a été retirée).
- **Archive** : le fichier d'export est copié dans Blob (`imports/`) ou `./data/imports/`, et le rapport est enregistré dans `import_archives`. `raw` n'est pas importé.
- Options : `--dry-run` (tout exécuter puis annuler), `--no-archive`, `--users BL=email,PM=email`.

Résultat sur l'export du 5 décembre 2026 : 720 comptes, 13 261 contacts, 5 538 interactions (5 540 participants), 3 583 inscriptions à des évènements, 262 entrées de cold call, 68 liens Notion (+ 1 orphelin), 18 réunions Granola, 9 évènements. Durée : environ 1,2 s.

## Schéma de base (packages/db/prisma/schema.prisma)

Toutes les tables métier ont `extra jsonb`, `version` (verrou optimiste), `created_at`, `updated_at`, et `deleted_at` pour la suppression logique.

| Table | Rôle | Source dans l'export |
|---|---|---|
| `users` | BL / PM, tokens chiffrés | `users` |
| `accounts` | comptes | `accounts` |
| `contacts` | contacts, `search_text` normalisé pour la recherche | `contacts` |
| `events` | évènements, `legacy_key` = hash de l'ancienne app | `settings.ev` |
| `contact_events` | inscription (`evl`), rencontre (`met` ← `evm`), suivi (`followup` ← `evf`) | `contacts[]` |
| `call_list_entries` | liste de cold call par utilisateur | `contacts[].cl` |
| `account_event_tracking` | suivi d'un compte sur un évènement | `accounts[].evs` |
| `interactions` + `interaction_participants` | une réunion, N participants | `interactions` |
| `notion_note_links` | note Notion ↔ compte + contacts | `notionLinks` |
| `granola_meetings` | réunions déjà traitées (ne pas retraiter) | `granolaMeetings` |
| `event_photos`, `event_assignments` | photos et répartition BL/PM (conservées pour l'import de l'ancien export, plus utilisées par l'app) | `eventDocs` |
| `value_lists`, `value_aliases` | listes de valeurs et alias | `settings` |
| `app_settings`, `import_runs` | réglages JSON, historique d'imports | `settings` |
| `ai_summaries`, `ai_runs` | synthèses IA (compte, contact, brief salon), journal des appels | `ais`, `aie` |
| `audit_log` | annulation de la dernière action | nouveau |
| `import_archives` | rapport de chaque import | nouveau |

Écarts par rapport au brief, à valider :

- `accounts.notion_pages` est un `jsonb` `[{title, url}]` plutôt qu'un `text[]` : l'export porte un titre par page et l'app l'affiche.
- `settings.imports` va dans une table `import_runs` (page Admin) plutôt que dans `app_settings`.
- `accounts.suggestions` / `suggestions_dismissed` restent sur le compte (pastilles à valider), les synthèses `ais` / `aie` vont dans `ai_summaries`.
- `events.id` est le libellé technique de l'export (ex. « Veeva Summit 2026 – Contacts »), `label` le libellé affiché.
- Les évènements ne sont pas dans `value_lists` : la table `events` porte dates, couleur et clé héritée.

## Tests

```bash
createdb sbcrm_test                      # ou TEST_DATABASE_URL vers une base vide
TEST_DATABASE_URL=postgresql://sbcrm:sbcrm@localhost:5432/sbcrm_test npm run db:migrate -- (avec DATABASE_URL=…)
TEST_DATABASE_URL=… SBCRM_EXPORT_FILE=chemin/export.json npm test
```

- `tests/core.test.ts` : hash `evKey` vérifié contre les clés réelles de l'export, alias et chaînes, dates, key people (Marketing exclu), dernier contact incluant Gmail et Notion.
- `tests/import-mini.test.ts` : fixture synthétique couvrant alias, anciennes clés, suppression logique, participants multiples, orphelins, photos, rollback sur écart de comptes, idempotence.
- `tests/coldcall-events.test.ts` : règles métier pures du cold call (effets de chaque résultat d'appel, numéros) et des évènements (statut après rencontre, évènement par défaut, « déjà rencontré en RDV »).
- `tests/import-real.test.ts` : sur l'export réel (ignoré si `SBCRM_EXPORT_FILE` est absent) : comptes par table, RDV MSD du 4/12/2026 avec 3 participants, participant secondaire, alias appliqués, listes de cold call BL et PM, rencontres rattachées au bon évènement.

L'export réel contient des données personnelles : il n'est pas dans le dépôt.

### Tests end-to-end (Playwright)

```bash
DATABASE_URL=… npm run build -w @sbcrm/web && DATABASE_URL=… npm run start -w @sbcrm/web -- -p 3100   # ou npm run dev
npm run test:e2e                                  # E2E_BASE_URL par défaut : http://127.0.0.1:3100
```

Les tests lisent `/api/contacts/index` et `/api/accounts/index` pour choisir leurs données (il faut au moins un compte avec deux contacts et un évènement avec des inscrits) : navigation, sélecteur « moi = », recherche dans la liste, fiche compte, étoile key people, signalement d'un numéro faux, cycle complet d'une interaction à plusieurs participants, cold call (ajout depuis la liste, date de rappel, session avec résultat au clavier, liste de l'autre utilisateur, vue Chasse) et events (rencontre en Live, résumé, modification, export CSV, retrait). Ils nettoient ce qu'ils créent (suppression logique) mais ne doivent pas tourner contre la production.

## Écrans livrés à l'étape (b)

- **Accueil** : la racine `/` renvoie vers les comptes (pas de dashboard). Sur mobile, les onglets Pipeline et Admin sont masqués.
- **Contacts** : liste reprise de l'artefact (index chargé une fois via `/api/contacts/index`, rafraîchi toutes les 15 s, filtré en mémoire) : sélecteur owner Tous / Boris / Paul, grande recherche, filtres multi-sélection (catégorie, industrie, compte, pays, campagne, événement, canal d'approche, état du téléphone, activité, date d'import), puces ★ Key people / ☎ Ma liste d'appels / statuts avec compteurs, mode déplacement (ville), tableau éditable en ligne (prénom, nom, poste, statut, email, téléphone, canal d'approche, pays, catégorie), ★ key people et ☎ liste d'appels au clic, bouton Interactions qui ouvre le bandeau contact, sélection multiple avec actions groupées (statut, ajout / retrait de ma liste d'appels), tri par colonne, 100 lignes puis « Afficher plus ».
- **Fiche contact** : uniquement le **panneau latéral** (`ContactDrawer`, ouvert au clic sur un contact partout dans l'app, reflété dans `?c=<id>`) : en-tête (statut, ☎ liste d'appels, LinkedIn, ★), résumé IA, historique fusionné (interactions CRM, notes de RDV, notes Notion du cache, fils Gmail, rencontres salon) filtrable, ajout / modification / suppression d'interaction, champs éditables (manager, N-1 via l'organigramme, évènements, email / téléphone avec signalement « faux » et étincelle ✦ FullEnrich), suppression. Il n'y a plus de page `/contacts/<id>` : l'ancienne URL redirige vers la page du compte avec le panneau ouvert.
- **Comptes** : liste avec filtres et tris, fiche compte avec attributs (CRM, NBA, RFP, voice reporting, marketing), suggestions IA à accepter / rejeter, contacts du compte (key people en premier), interactions du compte, notes Notion, suivi salons.
- **moi = Boris / Paul** : cookie `sb_me`, utilisé comme auteur des interactions et de l'audit en attendant Auth.js (étape (e)).

## Écrans livrés à l'étape (c)

- **Chasse / Cold Call** (`/cold-call`) : liste personnelle (Boris / Paul, bascule « Liste de »), groupes *En retard ou aujourd'hui* (par date) / *À appeler* (key people d'abord, puis ordre manuel par glisser-déposer, `call_list_entries.sort_order`) / *Planifiés plus tard* (par date), date de rappel modifiable, retrait, numéro en lien `tel:` (appel direct sur mobile), ☎ dans les listes et fiches pour ajouter / retirer. Vue **Chasse** : key people à adresser compte par compte (statut hors RDV, absents de la liste) avec ajout direct à la liste. Pas de statistiques, pas d'export, pas de délai de rappel automatique.
- **COLD CALL PARTY !!** : session plein écran (fond marine) sur les contacts en retard ou sans date, fiche (téléphone `tel:`, LinkedIn, email, 5 derniers échanges, notes Notion, notes), note d'appel dictée à la voix (reconnaissance vocale du navigateur, fr-FR : Chrome, Edge, Safari) puis « ✦ Mettre au propre » par l'IA (`polishCallNote`, usage `call_note_polish`, sans rien inventer), résultat au clic ou au clavier (touches 1 à 7, Messagerie en premier sur toute la largeur puis deux par ligne, Échap pour quitter) ; le ☎ vert en haut de la fiche retire le contact de la liste. Les effets d'un résultat sont dans `packages/core/src/coldcall.ts` (`callOutcomeEffects`, testé) : statut, reste en liste sans date automatique, numéro faux avec bascule sur le n° secondaire, interaction « Call » (`source = cold-call`).
- **Events** (écran refait sur les maquettes de décembre 2026 : en-tête puce évènement + date + Live / Résumé / Duel, pop-ups pour la rencontre, le brief IA, l'ajout d'un compte ou d'une personne) : sélecteur d'évènement (par défaut : le prochain daté, sinon le plus inscrit), dates modifiables, création d'évènement, barres « comptes vus » et « Key People vus » (Key People = Commercial excellence, Digital, IT, Sales ops ; Marketing exclu ; pas de case manuelle sur les comptes).
  - *Live* : « Je viens de parler à… », filtres À voir / Vus / Tous / Mes comptes, Tous / ★ Key People / 📅 RDV (déjà rencontrés en RDV : RDV loggués, notes Notion, statut), comptes présents dépliables, rencontre en un clic (résultat, note, follow up), ajout d'une personne ou d'un compte présent, follow up → ma liste de cold call. Une rencontre crée l'interaction « Événement » liée (`met.ix`) et applique les règles de statut (`statusAfterEncounter`).
  - *Résumé* : 4 tuiles (comptes touchés, Key People rencontrés, RDV pris sur place + post-évènement, follow up faits), filtres Tous / Boris / Paul et par résultat, tableau par société (meilleur résultat, follow up, prochaine étape, édition en ligne), fil du salon, export CSV des rencontres.
  - *⚔ Duel* : Boris vs Paul sur 6 manches, par catégorie et par jour, sans notes détaillées.
- **Régions commerciales des comptes** : liste fermée **Europe, NORAM, LATAM, JAPAC** (`REGIONS` dans `packages/core/src/regions.ts` ; Europe couvre aussi Moyen-Orient et Afrique, ex-EMEA). Migration `20261213110000_account_regions` : France / EMEA → Europe, puis région recalculée d'après le pays quand il est renseigné. `regionOf(lieu)` déduit la région d'un lieu libre ; un compte sans pays reconnu garde une région vide (ou celle choisie à l'import).
- **Création en pop-up** : « + Nouveau contact » (liste des contacts, compte), « + Nouveau compte » (liste des comptes) ouvrent une fenêtre modale (`components/Modal.tsx`, `NewContactModal`, `NewAccountModal`) ; le contact créé s'ouvre dans le panneau de droite, le compte créé ouvre sa fiche. Les anciennes pages `/contacts/nouveau` et `/comptes/nouveau` redirigent vers la liste avec la pop-up ouverte.
- **Police** : Lexend auto-hébergée via `next/font/google` (téléchargée au build, variable CSS `--font-lexend`), plus de requête vers Google Fonts à l'exécution ; corps en 300, menus (en-tête, Admin) en 400/500.
- **Icônes** : `components/CalendarIcon.tsx` (calendrier) et `components/PhoneIcon.tsx` (téléphone) remplacent les emojis partout ; sur Events, la pastille calendrier d'un compte ouvre la liste de ses RDV (date, titre, auteur, participants cliquables).
- Export Google Contacts (libellé « Prospection ») : assuré par le script Apps Script décrit dans « Admin › Google Contacts » (plus de Google Sheet).

## Couche IA livrée à l'étape (d)

Tous les appels IA passent par le paquet `packages/ai` (`@sbcrm/ai`) et, côté app, par `apps/web/src/lib/ai/` : aucun SDK n'est appelé ailleurs.

- **Fournisseur par variable d'environnement** (`AI_PROVIDER`) : `azure-foundry` (défaut en prod ; SDK `@anthropic-ai/foundry-sdk`, identité managée via `DefaultAzureCredential`, `AZURE_FOUNDRY_API_KEY` possible en dev), `azure-openai` (SDK OpenAI, identité managée), `anthropic` (`@anthropic-ai/sdk`, `ANTHROPIC_API_KEY`), `mock` (réponses de démonstration marquées comme telles, pour tester l'interface sans IA) et `none` (IA désactivée : les écrans n'affichent que les synthèses existantes). Les modèles sont des noms de déploiement par niveau (`AI_MODEL_FAST` / `AI_MODEL_DEFAULT` / `AI_MODEL_SMART`) ; pour `anthropic` la valeur par défaut est `claude-haiku-5-5` à tous les niveaux.
- **Sortie JSON validée par Zod** (sorties structurées du SDK quand le fournisseur les propose, sinon extraction du JSON du texte), **une relance** si la réponse est invalide, refus et quotas remontés en français.
- **Classification à l'import** (`packages/ai/src/prompts/classify.ts`, `apps/web/src/lib/ai/classify.ts`, route `POST /api/admin/import/classify`) : catégorie de poste parmi les valeurs de la liste `jc` et région parmi JAPAC / Europe / LATAM / NORAM ; réponse normalisée (`classifyClean`), repli silencieux sur les règles si l'IA échoue.
- **Journal `ai_runs`** : usage, fournisseur, modèle, niveau, tokens, durée, statut (`ok`, `ok_retry`, `error`) et message d'erreur ; jamais le contenu des prompts. Visible dans **Admin › IA** avec la configuration (sans secret) et les totaux par usage.
- **Prompts versionnés** dans `packages/ai/src/prompts/`, repris à l'identique de l'ancienne app (persona en système, reste en message) : synthèse contact (`aisGenerate('c')`), synthèse compte (`aisGenerate('a')`), brief salon (`aisGenerate('e')`), brief « Contexte » d'une note (`nnBrief` + `nnOrgLines`, mise en forme Markdown incluse ; branché sur la création de note Notion à l'étape (e)) et suggestions de champs (`SUG_F`, extraction stricte). Les limites (nombre de notes, caractères par note, interactions) sont celles de `crm.html`.
- **Écrans** : bouton « ✦ Générer le résumé » / « ↻ Mettre à jour » sur les fiches contact et compte, avec fraîcheur (« n nouveautés depuis le … » / « à jour »), pied « Généré le … par … · n interactions · n notes Notion » ; « Infos détectées dans les notes » sur la fiche compte (analyse, puis Appliquer / Ignorer ; les suggestions déjà rejetées ou égales à la valeur actuelle ne reviennent pas) ; fenêtre « ✦ Brief » sur chaque compte présent dans Events › Live (génération automatique à l'ouverture si absent, « ↻ Régénérer »). Les synthèses sont stockées dans `ai_summaries` (`summary` et `event_brief`), les suggestions dans `accounts.suggestions`.
- **Texte des notes Notion** : `apps/web/src/lib/notion/pages.ts` lit les pages via l'API Notion (`NOTION_TOKEN`, cache 10 min) pour alimenter les prompts ; sans token, les prompts reçoivent « aucune » et Admin › IA le signale. La synchronisation des notes (liste, rattachements) reste à l'étape (e).
- **Tests** : `tests/ai.test.ts` (sélection du fournisseur par l'environnement sans appel réseau, relance sur JSON invalide, contenu exact des prompts, mise en forme du brief « Contexte », filtrage des suggestions) et `tests/e2e/ai.spec.ts` (parcours complets avec `AI_PROVIDER=mock`, ignoré sinon).
- **Décision Foundry** : modèles Claude **« Hosted on Azure »** (version `2` des déploiements : les données restent dans Azure), **`claude-haiku-5-5` pour les trois niveaux** (`fast`, `default`, `smart`). `claude-opus-5-5` reste déployable en option (`deployOpus`, voir « Déploiement Azure ») : il suffit alors de pointer `AI_MODEL_SMART` dessus.

Décisions techniques : Next.js 16 avec `cacheComponents: false` (toutes les pages sont dynamiques, lecture directe en base) ; `output: standalone` pour App Service ; actions serveur avec contrôle de version optimiste (`version`) et journal `audit_log` sur chaque écriture, pour l'« annuler » de l'Admin.

## Authentification (étape (e), partie 1)

- **Google via Auth.js** (`apps/web/src/auth.ts`, `auth.config.ts`, `proxy.ts`) : connexion réservée aux adresses `@sbrain.io` vérifiées et présentes dans `users` ; sessions JWT ; refresh token Google chiffré (AES-256-GCM, `TOKEN_ENCRYPTION_KEY`) pour les futurs accès Gmail / Sheets / Contacts (scopes demandés à la connexion).
- **Base vide** (premier déploiement, avant l'import) : `SBCRM_USERS="BL=<email>,PM=<email>"` autorise ces deux adresses et crée les utilisateurs avec les mêmes ids que l'import (`user_bl`, `user_pm`). Ensuite la table `users` fait foi.
- **Mode développement** : `AUTH_DEV_BYPASS=1` remplace la connexion par le sélecteur « moi = », uniquement quand l'hôte est `localhost` / `127.0.0.1`.
- Il n'existe **pas** de mode « accès ouvert » en production : la connexion Google est toujours exigée (l'ancienne variable `AUTH_OPEN_ACCESS` est ignorée ; la supprimer des variables GitHub).

## Notes de RDV : intégration Granola → Notion → CRM

Les comptes rendus de réunion vivent dans **Notion** (base de notes inline de la page du compte, dans la base Companies) ; le CRM garde l'interaction et le lien (`GRANOLA-NOTION-CRM-integration-spec.md`).

- **Granola → Notion → CRM** (`apps/web/src/lib/admin/granola.ts`, `lib/granolaMatch.ts`, `lib/notion/notes.ts`) : pour chaque réunion enregistrée par un utilisateur (clé API Granola personnelle, chiffrée), le CRM lit titre, date, participants et **résumé** (jamais la transcription), reconnaît le compte d'après les emails externes (+10 par email connu, +1 par domaine détenu à ≥ 70 %, domaines génériques et internes exclus), crée une **ligne dans la base de notes Notion du compte** (participants + résumé + lien Granola ; propriétés titre et date lues dans le schéma de la base, jamais codées en dur ; base « Pipe » exclue) et une **interaction RDV** (`source = granola`, `notionUrl`, tous les participants) ; les contacts « Pas adressé » passent à « Contacté ». Réunion interne → `skipped` ; client non reconnu, égalité entre comptes, pas de page ou pas de base de notes Notion, erreur Notion → `pending` avec la raison, à traiter dans **Admin › Granola** (compte à choisir, « Créer la note », « Ignorer »). Une réunion sans résumé n'est pas enregistrée et sera reprise. Transition de statut atomique : pas de doublon si deux synchronisations se chevauchent. Déclencheurs : webhook signé `note.generated`, synchronisation à l'usage (3 h au plus par utilisateur), « Synchroniser maintenant ».
- **Inventaire Notion d'un compte** (`notionInventory`) : pages liées (`notionPages`, liaison automatique dans Companies par nom normalisé, sinon `notionNone`), bases inline et sous-pages, lignes des bases (100, par date décroissante). Cache 24 h sur le compte (`notionNotesCache = {at, n, nl, d}`, **avec la liste des bases**) ; toute création de note relit Notion d'abord. Bouton « ↻ Notion » sur la fiche compte.
- **Création manuelle** (fiche contact › Nouvelle interaction › **RDV → Notion** : « Préparer un call ou un RDV ») : titre, date, type Call / RDV / Prep, participants du compte, journalisation CRM (jamais pour Prep), statut, brief IA « Contexte ». Même règle Notion ; s'il n'y a vraiment aucune base de notes, repli en sous-page de la page du compte. Une note interne au CRM (éditeur Tiptap) reste possible depuis cette fenêtre, sans Notion.
- **Restitution** : fiche compte = notes Notion de l'inventaire (titre, date, base d'origine, contacts rattachés : lien manuel, puis « prénom nom », puis prénom sans ambiguïté, « (Partenaire) » = note externe) ; timeline du contact = interactions RDV avec le lien Notion.

## Migration des notes Notion vers des notes de RDV natives

Admin › **Notes Notion → CRM** (`/admin/notion`, `lib/admin/notionMigration.ts`, table `notion_migrations`, une ligne par page Notion : id = `p<32hex>`).
1. **Extraire les notes Notion** : pour chaque note référencée dans le cache Notion des comptes (`accounts.notion_notes_cache`) et chaque lien `notion_note_links`, lecture de la page avec `NOTION_TOKEN` (titre, propriété date, blocs → HTML du sous-ensemble de l'éditeur de notes : `lib/notion/html.ts`), puis **rapprochement automatique** (`lib/notionMatch.ts`) : compte (fiche d'origine), date (fiche Notion > propriété date > date dans le titre > création de la page), participants (contacts liés + contacts du compte cités par nom ou email), action (**créer** une note de RDV, **ajouter** au RDV / call du même jour, **compléter** la note qui porte déjà ce lien Notion), confiance (sûre = date fiable + participant, à vérifier, incertaine). L'extraction tourne **en tâche de fond** (`after()`), par lots de 20 avec ~3 requêtes Notion par seconde, état dans `app_settings.notionmig` ; elle est **reprenable** (les pages déjà en table sont sautées) et la page se rafraîchit toute seule. Une page illisible (non partagée avec l'intégration) garde sa ligne avec l'erreur et un bouton « Relire ».
2. **Validation** : tableau ligne par ligne (date, compte, titre, participants, action, aperçu du contenu) ; « Valider » applique tout de suite, « Ignorer » met de côté (réversible), « Valider les lignes sûres » traite en masse celles dont date et participant sont certains.
3. **Application** : note de RDV `source = "notion"` avec le HTML extrait, `notion_url` de la page d'origine, auteur = propriétaire du compte, participants (le premier est principal) ; fusion ou complément = ajout d'une section « Note Notion » au corps existant, participants complétés, `extra.notionMigration` posé. Idempotent par page ; audit. Une fois migrée, la note disparaît de la liste « Note Notion » de l'historique (le lien est porté par l'interaction) et s'affiche comme un RDV natif avec le badge Notion.

## Admin (étape (e), partie 2)

Toutes les pages sont sous `/admin` (sidebar Données / Intégrations / Listes de valeurs / Réglages ; masqué sur mobile dans la navigation, mais utilisable). Les actions serveur sont dans `apps/web/src/app/actions/{admin,merge,integrations}.ts`, la logique pure (sans base) dans `packages/core/src/import.ts` et `merge.ts` (testés dans `tests/import-core.test.ts`).

- **Import Excel / CSV** (`/admin/import`) : reprise de l'assistant de l'artefact en 4 étapes. 1) dépôt d'un fichier `.xlsx` / `.xls` / `.csv` (lu côté serveur avec SheetJS, 5 000 lignes max, choix de la feuille et détection de la ligne d'en-tête) ; 2) correspondance des colonnes (détection automatique des libellés de l'ancienne app, pays déduit de la ville, catégorie déduite du poste), rattachement optionnel à un évènement (existant ou créé avec ses dates), valeurs par défaut (campagne, canal, statut, qualité, propriétaire, région, compte) ; 3) **dédoublonnage** puis **classification par l'IA** (usages `import_categories` / `import_regions`, niveau rapide, lots de 80) : la catégorie de poste est proposée d'après l'intitulé pour les lignes sans catégorie explicite dans le fichier (les règles par mots-clés restent le repli), et la région du nouveau compte est déduite du pays (table des pays connus, IA pour les lieux non reconnus) ; les propositions sont marquées ✦ et modifiables ligne par ligne ou par lot : chaque ligne est comparée aux contacts existants (email, LinkedIn, nom + compte) et aux autres lignes du fichier, avec le compte résolu (nom, domaine de l'email, alias) ou créé en compte « stub » ; les lignes s'éditent en place (statut, catégorie, canal, compte) et par lot ; 4) exécution dans une transaction : les doublons sont enrichis (champs vides complétés, évènement et note ajoutés, détail conservé dans `import_runs.merge_details`), les nouveaux contacts portent `import_meta.importId`. Chaque import est listé avec son auteur, ses compteurs et un bouton **Annuler** (suppression logique des contacts et comptes créés, restauration des champs fusionnés s'ils n'ont pas bougé depuis, suppression de l'évènement créé s'il est vide).
- **Doublons** (`/admin/doublons`) : fusion de deux comptes (choix champ par champ, pages Notion réunies, contacts, interactions, notes et suivi salon déplacés, doublons de contacts détectés entre les deux comptes et fusionnés ou conservés au choix) et de deux contacts (champ par champ, union des évènements, listes d'appels et signalements, participations et photos déplacées, l'autre fiche passe en suppression logique avec `extra.mergedInto`). Liste des doublons probables de contacts (même nom) avec « Comparer ».
- **Sauvegarde** (`/admin/sauvegarde`) : compteurs, exports CSV (`/api/admin/export?kind=acc|ct|ix|call`) et l'import JSON de l'ancienne app. Case **Échantillon** (N comptes × M contacts, `--sample 10x2` en ligne de commande) pour un test d'import : listes de valeurs (statuts, catégories, canaux), évènements, utilisateurs et réglages sont importés en entier ; seuls N comptes ayant au moins M contacts sont chargés, répartis entre les propriétaires (N/2 de Boris, N/2 de Paul, dans l'ordre de l'export), avec M contacts chacun (ceux qui ont le plus d'interactions) et les interactions dont tous les participants sont gardés. Le contrôle des comptes porte alors sur les volumes de l'échantillon, rien n'est archivé, et relancer l'import complet ensuite met à jour ces fiches sans doublon (upsert par id). Les listes de valeurs viennent uniquement de l'export (aucune valeur par défaut dans le code) : l'app affiche partout le libellé (`l`) de l'ancienne app, par exemple « Commercial Excellence » pour la valeur technique `Sales ops`.
- **Google Contacts** (`/admin/google-contacts`) : plus de Google Sheet intermédiaire. L'app expose `/api/gsync/<owner>?key=<jeton>` (jeton par utilisateur, généré / régénéré depuis la page, comparé en temps constant, stocké dans `app_settings.gsync`) qui renvoie la liste d'appels avec un numéro valide ; la page fournit le script Google Apps Script (à coller dans script.google.com avec le manifeste affiché, déclencheur horaire) qui crée / met à jour les contacts sous le libellé « Prospection » via l'API People, avec le comportement au retrait de la liste (conserver, retirer le libellé ou supprimer). La date de dernière lecture par le script est affichée. L'URL de base vient de `APP_BASE_URL` si défini, sinon de l'hôte de la requête.
- **Intégrations** (`/admin/integrations`) : Notion, Gmail et FullEnrich sur la même page avec leur état réel (`NOTION_TOKEN` et `FULLENRICH_API_KEY` présents ou non, compteurs de notes et de fils en base, **crédits FullEnrich restants** lus en direct sur `GET /api/v2/account/credits`). **Scan Gmail** (`apps/web/src/lib/admin/gmail.ts`) : avec le jeton Google de chaque personne (accès « Gmail (lecture) » accordé à la connexion), le CRM liste les fils récents de sa boîte (`threads.list` avec `after:`, puis `threads.get` en `format=metadata` : From, To, Cc, Subject ; jamais le corps) et les rattache aux contacts dont l'adresse email figure dans les en-têtes (adresses internes ignorées) : `contacts.gmail_meta["<code>_<threadId>"] = {by, dir, dt, n, s}` (sens du dernier message, date en heure de Paris, nombre de messages, sujet). Premier passage sur 90 jours (400 fils max), ensuite depuis le dernier scan avec 2 jours de marge ; déclenché **toutes les 15 min à l'usage** (après la réponse, `after()` dans `layout.tsx`) et par « Scanner ma boîte maintenant ». Le rapport (ou l'erreur : jeton révoqué, accès Gmail non accordé) s'affiche par personne.
- **FullEnrich** (`lib/fullenrich.ts`, `app/actions/enrich.ts`) : l'étincelle ✦ à côté des champs Email et Téléphone du panneau contact lance `POST /contact/enrich/bulk` (prénom, nom, domaine email du compte ou nom du compte, profil LinkedIn ; `contact.work_emails` ou `contact.phones`), puis interroge le résultat toutes les 6 s ; l'email pro ou le mobile le plus probable remplit le champ s'il est vide (sinon il est proposé dans le message, un mobile va en tél. secondaire). État par champ dans `contacts.enrich_meta` (`pending` / `found` / `none` / `err`, date, valeur, coût). Un email signalé faux bloque la recherche. Clé d'équipe `FULLENRICH_API_KEY` (Key Vault), jamais côté client.
- **Granola** (`/admin/granola`, `lib/admin/granola.ts`) : API publique v1 (`GET /v1/notes?created_after=&page_size=30` puis `GET /v1/notes/{id}` : `attendees[].email`, `calendar_event.invitees`, `summary_markdown`, `web_url`), clé personnelle `grn_…` de chaque utilisateur (Granola : Connect → Personal API keys), saisie dans **Mon profil** et chiffrée en base. Trois déclencheurs : le **webhook** `POST /api/webhooks/granola` (événements `note.generated` / `note.edited`, signature Standard Webhooks HMAC-SHA256 vérifiée avec `GRANOLA_WEBHOOK_SECRET`, réponse immédiate puis traitement après la réponse ; la note est relue avec la clé de son propriétaire, sinon celle du premier utilisateur qui la voit ; plan Business requis côté Granola), la **synchronisation à l'usage** (à chaque page servie, en arrière-plan, au plus toutes les 15 minutes par utilisateur : `syncIfStale`) et « Synchroniser maintenant ». Traitement d'une note : participants externes (hors `sbrain.io` et domaines des utilisateurs) → contacts connus par email, sinon compte par domaine majoritaire (≥ 70 %) ; réunion interne → ignorée ; client non reconnu → « À rattacher » (sélecteur de compte) ; **s'il existe déjà une interaction ce jour-là sur le compte**, rien n'est écrit : la réunion passe en **proposition** (`status = proposed`, `extra.proposeIx`), visible dans Admin › Granola et en bandeau sur la fiche du compte, avec « Ajouter à la note » (résumé ajouté au corps de la note, participants complétés), « Créer un RDV séparé » ou « Ignorer » ; sinon un **RDV** de source `granola` est créé avec les contacts présents (participant principal = premier contact reconnu). Un résumé modifié dans Granola (`note.edited`) met à jour le RDV tant qu'il n'a pas été retouché dans le CRM. Idempotent : une note = une ligne `granola_meetings`.
- **Listes de valeurs** (`/admin/listes/ct|acc|jc|ap`) : statuts de contacts, statuts de comptes, catégories de contacts et canaux d'approche : renommage en ligne, couleur (palette de l'app), ordre ↑↓, compteur d'utilisation, ajout, suppression avec valeur de remplacement (obligatoire pour les statuts ; les contacts / comptes sont réécrits et un alias `value_aliases` est conservé pour les imports), fusion de plusieurs valeurs en une (catégories et canaux). Les valeurs système ne se suppriment pas.
- **Événements** (`/admin/evenements`) : nom, couleur, dates de début / fin, nombre d'inscrits, création, suppression avec report des inscrits sur un autre évènement (la partie photos a été retirée de l'app).
- **Tests** : `tests/e2e/admin.spec.ts` (navigation, cycle d'un canal d'approche, import d'un `.xlsx` généré avec vérification du mapping, du doublon par email, du compte créé, puis annulation).

## Pipeline (deals / forecast)

Page **Pipeline** (bureau uniquement, comme Admin) selon `PIPELINE-SecondBrain-CRM-spec.md` : opportunités en k€ (PS one-shot et ARR), 7 étapes à probabilité (`1. Discovery` 10 % → `6. Closed` 100 %, `Perdu` 0 %), montants **pondérés** = montant × probabilité.

- **Filtres** (mémorisés par utilisateur dans `app_settings`, clé `prefs:pipeline:<code>`) : année (Toutes + années des deals, des objectifs et année courante), owner, type de revenu (Licences + PS / Licences / PS), statut (Tous / En cours / Closed / Perdus), vue.
- **KPIs** sur les deals filtrés hors Perdu : ARR et PS pondérés avec atteinte / couverture / écart par rapport à l'objectif de l'année choisie, Signé (Closed), Deals ouverts (détail Closing · Legal · Nego) ; bandeau Q1..Q4.
- **Vues** : Kanban par étape (glisser-déposer = changement d'étape ; colonne Perdu repliée), Par trimestre (glisser-déposer = trimestre / année de signature), Tableau triable avec ligne Total. Clic sur une carte ou une ligne = éditeur (nom, compte cherchable, étape, PS, ARR, signature prévue, owner, commentaire, contacts du compte, historique des 12 derniers changements). Suppression logique annulable (bouton Annuler du toast ou ⌘Z / Ctrl+Z).
- **Historique** `deal_history` : `new`, `st`, `ps`, `arr`, `q` (trimestre / année), `owner`, `account` ; 40 dernières entrées conservées.
- **Admin › Pipeline** : probabilités par étape (appliquées immédiatement), objectifs annuels PS / ARR, identifiant de la feuille Google, import **Forecast.xlsx** (onglet Pipeline + onglet Paramètres facultatif ; dédoublonnage nom + année + trimestre ; rattachement automatique au compte d'après le nom du deal, mots vides ignorés).
- **↗ Google Sheets** : écrit tous les deals (14 colonnes, §7.2 de la spec) dans l'onglet `Pipeline` de la feuille configurée, avec le compte Google de la personne (scope Sheets accordé à la connexion), puis l'ouvre dans un nouvel onglet.
- **Import de l'export JSON** : section `deals[]` si présente, sinon `raw.overlay.*.dl` (exports antérieurs) ; `settings.pipe` → `app_settings.pipeline` (probabilités, objectifs), `constants.googleSheets.pipeline` → feuille d'export. Les ids des deals (`d-…`) sont conservés. Calculs partagés dans `packages/core/src/pipeline.ts` (serveur, client, scripts).
- Pas d'encart Opportunités sur la fiche compte (voulu). La base Notion « Pipe » n'est ni synchronisée ni interrogée par l'app (les notes Notion d'un compte viennent de ses pages liées, jamais d'une recherche de base).

## Outreach (campaigns email + LinkedIn, « Lead Zeppelin » intégré au CRM)

Onglet **Outreach** (bureau) selon `Lead Zeppelin - Brief Claude Code.md`, `Lead Zeppelin - Connexions CRM.md` et la maquette de Paul, mais **dans le CRM** : même base, mêmes actions serveur, pas d'API ni de file de messages entre deux applications. Les contacts restent ceux du CRM (rien n'est importé ni copié).

- **Templates** (`/outreach`) : les 4 templates validés par Paul sont créés à la première visite depuis `packages/core/src/outreachTemplates.json` (textes anglais importés tels quels). Éditeur : nom, profils cibles, objectif, ancrage sur la date d'un évènement (jours négatifs), règles d'arrêt, étapes (invitation LinkedIn, email nouveau fil ou réponse dans le fil, message LinkedIn, InMail, branche « selon la connexion LinkedIn », tâche note vocale / cold call / répondre), jour ou fenêtre de jours, « attendre N jours » qui décale les suivantes, condition (toujours, pas connecté, aucun appel abouti, inscrit / présent / absent au webinar, sans RDV), versions A/B, liens `[mot](url)`, consigne interne jamais envoyée. Dupliquer, créer une campaign.
- **Campaigns** (`/outreach/campaigns`) : nouvelle campaign = template + expéditeur (Paul, Boris, Lola, ou le propriétaire de chaque contact) + démarrage + **prospects par critères (ET)** : évènement et statut de participation, dernier échange (jamais / pas depuis X mois, d'après le dernier échange CRM, Gmail, Notion, campaigns), sociétés, pays, statut et industrie du compte, key people, catégorie de poste, propriétaire, statut du contact ; aperçu recalculé à chaque changement (nombre, liste décochable, exclus d'office avec la raison : ne plus contacter, compte en Pipe ou Customer, déjà en campaign, contacté par une campaign depuis moins de 90 j, ni email ni LinkedIn), ajout à la main. La campaign **copie** le template ; ajustement des étapes avant lancement (option « enregistrer aussi comme template ») ; en cours, seules les étapes pas encore enclenchées se modifient, tout va dans l'historique. Suivi : avancement par étape, répartition des prospects, table des prospects (parcours, étape, prochaine action, message template ou personnalisé), pause, reprise, arrêt.
- **Moteur** (`lib/outreach/engine.ts`) : un passage par minute dans le processus Next (`src/instrumentation.ts`, désactivable avec `OUTREACH_TICK=0`) ou à la demande (`POST /api/outreach/tick` connecté, ou jeton `OUTREACH_TICK_TOKEN` ; bouton « Lancer un passage » dans Envois planifiés). Conditions évaluées juste avant chaque étape ; envois planifiés dans la fenêtre à l'heure du prospect (pays du contact, sinon du compte), hors jours fériés du pays, espacés au hasard (4 à 11 min par compte), sous plafonds par compte et par jour avec montée en charge des invitations ; une ligne `outreach_sends` unique par prospect et étape (jamais deux envois) ; relecture de la fiche juste avant l'envoi ; branche « selon la connexion » (acceptée → note vocale ou message ; sinon après N jours → InMail, cold call ou saut) ; **cold call poussé dans la liste Chasse** du propriétaire du contact (origine, script, fenêtre, essais ; retiré si la campaign s'arrête) ; notes vocales dans **Chasse › Voice note** ; tâche « répondre » quand un prospect répond. Historique de chaque envoi sur la fiche (interaction source `outreach`).
- **Arrêts** : « ne plus contacter » (champ `contacts.do_not_contact`, bouton dans le panneau contact), RDV (statut du contact, interaction RDV, résultat de cold call « RDV fixé »), compte passé en Pipe ou Customer, « pas intéressé » au cold call, suppression ou fusion de contact (les prospects suivent la fiche conservée), réponse du prospect, rebond (emails sautés), absence du bureau (pause). Un appel abouti rend la condition « aucun appel abouti » fausse.
- **Envois planifiés** (`/outreach/envois`) : fenêtre, écart, plafonds consommés par compte, liste horaire (statut, envoyé par, « Voir / modifier » tant que le message n'est pas pris en charge), actions manuelles du jour. **Règles** (`/outreach/regles`) : comptes Unipile (identifiant saisi ou lien de connexion hébergé), fenêtre, rythme, plafonds, montée en charge, délai de réinscription, **mode essai** (par défaut : tout est planifié et journalisé, rien ne part), tâche Chasse à la réponse.
- **Panneau contact** : bloc Outreach (campaign, état, prochaine étape, décaler, retirer, a répondu, ne plus contacter) et messages du prospect : étapes passées figées, étapes à venir modifiables pour ce prospect seul (`outreach_overrides`), retour au texte de la campaign.
- **Unipile** (`lib/outreach/unipile.ts`, API v2) : `UNIPILE_API_KEY`, `UNIPILE_DSN` (secrets GitHub → Key Vault) ; sans ces variables le module reste en mode essai. Webhooks `POST /api/webhooks/unipile?token=<UNIPILE_WEBHOOK_SECRET>` (secret dans l'adresse, ou en-tête `X-Webhook-Secret`, ou signature HMAC), dédoublonnés dans `outreach_inbox` : réponse LinkedIn ou email (arrêt + historique + tâche), rebond, absence du bureau, invitation acceptée, état des comptes. Les chemins de l'API suivent la documentation v2 et sont à vérifier sur le compte réel avant la première campaign en envois réels.
- Tables : `outreach_templates`, `outreach_campaigns`, `outreach_prospects` (→ `contacts`), `outreach_overrides`, `outreach_sends`, `outreach_tasks`, `outreach_accounts`, `outreach_inbox` ; colonnes `call_list_entries.source/campaign_id/campaign_name/step/script/window_end/max_attempts/attempts`, `contacts.do_not_contact`, `contact_events.participation` (inscrit / présent / absent, pour les conditions webinar). Réglages dans `app_settings.outreach`.

## Déploiement Azure (étape (f), livré en avance)

Tout passe par **GitHub Actions** (`.github/workflows/deploy.yml`, à chaque push sur `main` ou à la demande) : tests → paquet standalone → `infra/main.bicep` → migrations Prisma → `az webapp deploy`. Tant que les secrets `AZURE_*` sont absents, seuls les tests tournent et le déploiement est ignoré. Ressources (groupe `rg-sb-webapp`, région de la web app) : Log Analytics + Application Insights, compte de stockage (`event-photos`, `exports`, `imports` ; pas de clés partagées, identité managée uniquement), PostgreSQL Flexible Server `pg-sbcrm-<suffixe>` (PG16, B1ms, 32 Go, sauvegardes 7 jours ; en **westeurope** par défaut, la Suède n'ayant pas de capacité Burstable à la création ; variables GitHub `PG_SKU` et `PG_LOCATION` pour changer ; le nom du serveur inclut sa région, changer de région crée donc un nouveau serveur vide), Azure AI Foundry `ai-sbcrm` + projet + déploiement `claude-haiku-5-5` (hébergé sur Azure), Key Vault `kv-sbcrm-<suffixe>` (access policies pour l'identité de déploiement et celle de la web app ; tous les secrets, référencés depuis les app settings), plan Linux B1 `asp-sbcrm` et la web app existante **`sb-sales-webapp`** (Node 22, `node apps/web/server.js`, identité managée). Par défaut, **aucune attribution de rôle Azure** n'est nécessaire (l'identité de déploiement n'a besoin que de Contributor) : le stockage et Foundry sont accédés par clé de compte conservée dans le Key Vault. Avec la variable GitHub `ASSIGN_ROLES=true` (identité de déploiement Owner), le Bicep attribue à la place les rôles Storage Blob Data Contributor et Cognitive Services User à l'identité managée et désactive les clés.

**Mise en place, une seule fois :**

1. **Entra ID** : exécuter `infra/setup-github-oidc.sh` dans Azure Cloud Shell (crée l'inscription d'application `github-secondbrain-crm`, l'identifiant fédéré GitHub pour la branche `main`, le rôle Contributor sur `rg-sb-webapp` et enregistre les fournisseurs de ressources ; affiche les trois ids à mettre dans les secrets GitHub). Il faut en plus pouvoir déployer des modèles Marketplace (Anthropic) sur l'abonnement.
2. **Google Cloud** (console.cloud.google.com, avec le compte Workspace `sbrain.io`) : créer un projet, **APIs & Services › OAuth consent screen** : type **Internal** (réservé aux comptes de l'organisation Workspace ; aucune validation Google nécessaire), ajouter les scopes `openid`, `email`, `profile`, `gmail.readonly`, `spreadsheets`, `contacts` ; **Credentials › Create credentials › OAuth client ID** : type *Web application*, origine `https://sb-sales-webapp.azurewebsites.net`, URI de redirection `https://sb-sales-webapp.azurewebsites.net/api/auth/callback/google` (et `http://localhost:3100/api/auth/callback/google` pour le dev) ; **Enabled APIs** : Gmail API, Google Sheets API, People API. Noter le *Client ID* et le *Client secret*.
3. **Secrets GitHub** (Settings › Secrets and variables › Actions) : `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` ; optionnels : `UNIPILE_API_KEY`, `UNIPILE_DSN`, `UNIPILE_WEBHOOK_SECRET` (Outreach), `NOTION_TOKEN`, `FULLENRICH_API_KEY`, `GRANOLA_WEBHOOK_SECRET`. Les autres secrets (mot de passe PostgreSQL, `AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY`) sont générés au premier déploiement et conservés dans le Key Vault.
4. **Variable GitHub** (Settings › Secrets and variables › Actions › Variables) : `SBCRM_USERS` = `BL=<email>,PM=<email>` (reportée dans l'app setting du même nom à chaque déploiement). Seuls ces comptes (table `users`, complétée par cette variable) peuvent se connecter, et uniquement avec un compte Google Workspace du domaine `sbrain.io` (email **et** claim `hd` vérifiés). **L'application est fermée par défaut** : sans `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`, la page de connexion explique ce qui manque et personne n'entre. Après le premier déploiement : se connecter, puis charger l'export JSON de l'ancienne app dans **Admin › Import** (simulation possible ; l'import est annulé au moindre écart de comptage ; le fichier est archivé dans le conteneur `imports`).
5. **Ménage** : l'ancien plan App Service de la démo n'est plus utilisé par `sb-sales-webapp` une fois celle-ci rattachée à `asp-sbcrm` ; il peut être supprimé.

Options du workflow : `deployOpus` (déploie aussi `claude-opus-5-5` ; l'ancien déploiement Opus, s'il existe, n'est pas supprimé par le Bicep). Paramètres Bicep : `claudeModelVersion` (`2` = hébergé sur Azure, `1` = hébergé chez Anthropic), `claudeCapacity` (milliers de tokens/minute), `modelProvider*` (informations demandées par Anthropic pour les modèles Marketplace).

Reste à faire pour l'étape (f) : export hebdomadaire JSON vers Blob (tâche planifiée), alertes App Insights.

## Application mobile (Android APK, version « light »)

Le CRM existe en **version light** pour le téléphone : uniquement **Chasse** (le module cold call : ma liste d'appels, COLD CALL PARTY, fiche contact en panneau) et **Events**, avec un accueil (tuiles du jour), des onglets flottants en bas d'écran et un bouton « CRM complet » pour revenir à l'application entière. Elle s'active en ouvrant **`/app`** (cookie `sb_light`, un an ; classe `html.light` pour les styles) et se désactive via `/app/quitter`. Même web app, même authentification Google, mêmes données : rien à déployer de plus.

**APK Android : coque [Capacitor](https://capacitorjs.com) dans `app-android/`** (même principe que les autres apps : `portefeuilles`, `ma-cave`…), qui charge la version light depuis `https://sb-sales-webapp.azurewebsites.net/app` (`server.url` de `capacitor.config.json`, identifiant `io.sbrain.crm`). Chaque déploiement du CRM met donc l'app à jour sans la reconstruire ; l'APK n'est à reconstruire que pour changer la coque (icône, plugins, permissions).

- `capacitor.config.json` : `server.url`, `appendUserAgent: "SecondBrainApp"` (le CRM reconnaît le WebView), couleurs ; `www/` : page affichée seulement sans réseau.
- `android/` : projet généré par `npx cap add android` (Capacitor 8) puis adapté : icônes et écran de lancement aux couleurs SecondBrain, `app/build.gradle` (signature avec `release.keystore` + `KEYSTORE_PASSWORD`, sinon clé debug), `AndroidManifest.xml` (intent-filter `io.sbrain.crm://auth`, voir ci-dessous). Plugins : `@capacitor/app`, `@capacitor/browser`.
- **Connexion Google** : Google refuse sa fenêtre de connexion dans un WebView. Dans l'app, le bouton « Se connecter avec Google » ouvre donc la page `/app/handoff` dans le navigateur système (Chrome Custom Tab, plugin Browser) ; une fois connecté, cette page crée un **jeton à usage unique** (signé avec `AUTH_SECRET`, 2 minutes, ligne `app_settings` supprimée à la consommation, `apps/web/src/lib/handoff.ts`) et renvoie vers `io.sbrain.crm://auth?t=…` ; l'app (`NativeBridge.tsx`, événement `appUrlOpen`) appelle `/api/handoff?t=…` qui pose le cookie de session Auth.js dans le WebView et ouvre Chasse. Aucun client OAuth Android à créer : c'est le client web existant qui sert. Dans ce WebView uniquement (User-Agent `SecondBrainApp`), la CSP autorise `'unsafe-inline'` pour les scripts, car Capacitor injecte son pont natif en script inline sans nonce.

**Construction : GitHub Actions** (`.github/workflows/android.yml`, à chaque push qui touche `app-android/`, ou « Run workflow ») : `npm ci`, `cap sync`, `gradlew assembleRelease`, puis publication de **`secondbrain.apk`** dans la release GitHub **android-latest** (toujours la dernière version) et en artefact du run. Secrets du dépôt, optionnels : `ANDROID_KEYSTORE_BASE64` (keystore PKCS12 en base64, alias `secondbrain`) et `ANDROID_KEYSTORE_PASSWORD`. Sans eux, l'APK est signé avec une clé debug : installable pour essayer, mais il faudra désinstaller l'app avant d'installer une version signée autrement. Créer le keystore une fois (à conserver dans `~/.config/secondbrain/`, **jamais dans le dépôt**) :

```bash
keytool -genkeypair -v -keystore ~/.config/secondbrain/android.keystore -storetype PKCS12 -alias secondbrain -keyalg RSA -keysize 2048 -validity 10000
```

```bash
base64 -i ~/.config/secondbrain/android.keystore | pbcopy   # → secret ANDROID_KEYSTORE_BASE64
```

**Installation** : depuis le téléphone, se connecter au CRM puis **Profil › Application Android › Télécharger secondbrain.apk** (le CRM sert l'APK de la dernière release à `/secondbrain.apk`, derrière la connexion ; le dépôt étant privé, la release GitHub elle-même n'est pas téléchargeable sans compte GitHub). Ouvrir le fichier et autoriser l'installation depuis ce navigateur. Au premier lancement, « Se connecter avec Google » → Chrome → retour automatique dans l'app.

**iOS** : pas de version native pour l'instant (`npx cap add ios` depuis un Mac avec Xcode, dans `app-android/`, en reprenant le même `capacitor.config.json` et l'intent `io.sbrain.crm` en *URL type*). En attendant, ouvrir `https://sb-sales-webapp.azurewebsites.net/app` dans Safari, Partager › **Sur l'écran d'accueil** : l'icône lance la version light en plein écran.

## Sécurité

Revue faite avec les classes d'attaque de [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) ; rapport et décisions dans `SECURITY-AUDIT.md`. En résumé : connexion Google limitée aux comptes `@sbrain.io` listés ; `proxy.ts` refuse tout sans session (401 sur `/api/*`, redirection sinon) **et** chaque route API / action serveur revérifie la session (`apiUser` / `getMe`) ; seules exceptions : `/api/auth/*` (Auth.js), `/api/webhooks/granola` (signature HMAC) et `/api/gsync/<owner>?key=` (jeton aléatoire par personne pour le script Apps Script, comparaison en temps constant) ; en-têtes de sécurité et CSP avec nonce sur chaque réponse ; secrets uniquement dans le Key Vault, tokens utilisateurs chiffrés AES-256-GCM ; exports CSV protégés contre l'injection de formule ; HTML des notes assaini par DOMPurify ; HTTPS seul, TLS 1.2 minimum.
