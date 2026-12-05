# SecondBrain CRM

Reconstruction du CRM de prospection SecondBrain (jusqu'ici une page HTML) en application web hébergée sur Azure :
Next.js (frontend + API), PostgreSQL (Prisma), Azure Functions pour les jobs, intégrations Notion / Gmail / Granola / FullEnrich, IA via Microsoft Foundry.

Interface en français ; code, tables et colonnes en anglais.

## État d'avancement

| Étape | Contenu | État |
|---|---|---|
| (a) | Monorepo, schéma de base, script d'import, tests | livré |
| (b) | Écrans Dashboard / Comptes / Contacts / Interactions | **livré, à valider** |
| (c) | Cold call + Events | à faire |
| (d) | Couche IA (`lib/ai/`) | à faire |
| (e) | Intégrations (Google, Notion, Granola, FullEnrich) | à faire |
| (f) | Infra Bicep + CI/CD GitHub Actions | à faire |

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
- **Photos** (`eventDocs` avec `img`) : téléversées dans Blob Storage (`event-photos/`), ou `./data/event-photos/` si `AZURE_STORAGE_ACCOUNT` est vide.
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
| `event_photos`, `event_assignments` | photos et répartition BL/PM | `eventDocs` |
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
- `tests/import-real.test.ts` : sur l'export réel (ignoré si `SBCRM_EXPORT_FILE` est absent) : comptes par table, RDV MSD du 4/12/2026 avec 3 participants, participant secondaire, alias appliqués, listes de cold call BL et PM, rencontres rattachées au bon évènement.

L'export réel contient des données personnelles : il n'est pas dans le dépôt.

### Tests end-to-end (Playwright)

```bash
DATABASE_URL=… npm run build -w @sbcrm/web && DATABASE_URL=… npm run start -w @sbcrm/web -- -p 3100   # ou npm run dev
npm run test:e2e                                  # E2E_BASE_URL par défaut : http://127.0.0.1:3100
```

Les tests lisent `/api/contacts/index` et `/api/accounts/index` pour choisir leurs données (il faut au moins un compte avec deux contacts) : navigation, sélecteur « moi = », recherche dans la liste, fiche compte, étoile key people, signalement d'un numéro faux, et le cycle complet d'une interaction à plusieurs participants (création, affichage chez chaque participant et sur le compte, modification, suppression logique). Ils nettoient ce qu'ils créent (suppression logique).

## Écrans livrés à l'étape (b)

- **Dashboard** : indicateurs (comptes, contacts, key people, RDV confirmés, interactions sur 30 jours) et les 12 dernières interactions.
- **Contacts** : liste virtualisée des 13 000 contacts (chargée une fois via `/api/contacts/index`, rafraîchie toutes les 15 s), recherche plein texte, filtres statut / catégorie / évènement / pays / campagne / propriétaire du compte / key people / importés depuis X jours, mode déplacement (ville + compteurs), tri par dernier contact (CRM + Notion + Gmail comme dans crm.html), étoile key people optimiste, raccourcis ☎ et interactions.
- **Fiche contact** : en-tête éditable (formulaire complet avec évènements, manager, canal), téléphone / email avec signalement « faux » (le bouton FullEnrich passe en rouge « Wrong email » comme dans l'app d'origine), historique fusionné (interactions CRM, notes Notion du cache, fils Gmail, rencontres salon) filtrable, ajout / modification / suppression d'interaction avec participants multiples, résumé IA (affiché si présent, génération à l'étape (d)).
- **Comptes** : liste avec filtres et tris, fiche compte avec attributs (CRM, NBA, RFP, voice reporting, marketing), suggestions IA à accepter / rejeter, contacts du compte (key people en premier), interactions du compte, notes Notion, suivi salons.
- **moi = Boris / Paul** : cookie `sb_me`, utilisé comme auteur des interactions et de l'audit en attendant Auth.js (étape (e)).

Décisions techniques : Next.js 16 avec `cacheComponents: false` (toutes les pages sont dynamiques, lecture directe en base) ; `output: standalone` pour App Service ; actions serveur avec contrôle de version optimiste (`version`) et journal `audit_log` sur chaque écriture, pour l'« annuler » de l'Admin.
