# Revue de sécurité — SecondBrain CRM

Revue faite le 13 décembre 2026 avec la méthode et les classes d'attaque de [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) (`ATTACK-CLASSES.md`, échelle de sévérité de `SKILL.md`), en lecture du code source (aucun code exécuté hors tests). Chaque constat nomme l'acteur, le chemin, le contrôle manquant, l'impact et le correctif, comme le demande le format `FINAL-REPORT.md` du skill.

**Étapes exécutées** : lecture de toutes les routes `apps/web/src/app/api/**`, de toutes les actions serveur `apps/web/src/app/actions/*.ts`, du garde `proxy.ts`, de la configuration Auth.js, de `lib/crypto.ts`, `lib/csv.ts`, `lib/admin/gsync.ts`, des composants qui injectent du HTML, du workflow de déploiement et du Bicep ; passe « contrôles absents ou inégaux » (comparaison des routes sœurs) ; passe « choses évidentes » (secrets en dur, `.env`, `eval`/`child_process`, redirections ouvertes, cookies, CORS, en-têtes).
**Étapes non exécutées** : analyse des dépendances contre OSV (à faire avec `npm audit` à chaque déploiement, voir « Faits pour les propriétaires »), reproduction en bac à sable, revue des fichiers compagnons du skill (CLIENT-SIDE, WEB-PROTOCOL-AND-AUTH).

Modèle de menace : application interne à deux utilisateurs (`BL`, `PM`), données personnelles de ~13 000 contacts, exposée sur Internet (`sb-sales-webapp.azurewebsites.net`). Acteur de moindre confiance = toute personne qui connaît l'URL ; second acteur = un compte Google hors `sbrain.io`. Les deux utilisateurs ont volontairement les mêmes droits (pas d'autorisation par enregistrement : voulu, hors périmètre).

## 1. Constats (classés par sévérité après vérification)

| # | Sévérité | Constat | État |
|---|---|---|---|
| 1 | **critique** | Accès ouvert en production : le déploiement activait `AUTH_OPEN_ACCESS=1` tant que les secrets Google n'étaient pas fournis (`deploy.yml`), donc toute l'application (contacts, notes, export CSV, import) était accessible sans authentification. Acteur : quiconque a l'URL. Contrôle manquant : authentification. | **Corrigé** : accès fermé par défaut ; l'accès ouvert n'existe que si la variable GitHub `AUTH_OPEN_ACCESS` vaut explicitement `1`. La page de connexion explique ce qui manque tant que `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` ne sont pas fournis. **Reste à faire par les propriétaires** : créer le client OAuth Google et ajouter les deux secrets (README, « Mise en place » étapes 2 et 3). |
| 2 | **élevée** (défense en profondeur, classe « contrôles absents ou inégaux ») | Quatre routes API (`/api/accounts/index`, `/api/contacts/index`, `/api/contacts/[id]/sheet`, `/api/events/export`) et quatre actions serveur (`loadEventBrief`, `polishCallNote`, `probableContactDups`, `noteBrief`) ne vérifiaient la session que par le garde `proxy.ts`. Un contournement du middleware (comme CVE-2025-29927 sur d'anciennes versions de Next.js, corrigée dans la version utilisée) aurait exposé l'index complet des contacts et le détail des fiches. | **Corrigé** : `apiUser()` (401 JSON) dans chaque route API, `getMe()` dans chaque action ; le garde n'est plus la seule barrière. |
| 3 | **moyenne** | Redirection ouverte sur `/connexion?callbackUrl=//evil.example` : la page acceptait tout chemin commençant par `/`, donc `//hôte` (URL relative au protocole) pour un utilisateur déjà connecté. Impact : hameçonnage après connexion. | **Corrigé** : seuls les chemins locaux (`/` non suivi de `/` ou `\`) sont acceptés ; Auth.js applique en plus son propre contrôle d'origine sur `redirectTo`. |
| 4 | **moyenne** | Restriction de domaine fondée sur le seul suffixe de l'email. Un compte Google hors Workspace portant un email vérifié `@sbrain.io` serait inattendu, mais le claim `hd` (domaine hébergé) est le contrôle fiable. | **Corrigé** : `hd === "sbrain.io"` exigé à la connexion (`auth.ts`) et demandé à Google (`hd` dans les paramètres d'autorisation) ; l'utilisateur doit en plus être dans la table `users` (ou `SBCRM_USERS`). |
| 5 | **moyenne** (classe « contenu actif dans les exports ») | Injection de formule CSV : une valeur importée (nom, poste, note) commençant par `=`, `@`, `+` ou `-` était écrite telle quelle dans les exports Admin / Events ; ouverte dans Excel elle s'exécute (`=HYPERLINK`, DDE). Acteur : auteur d'un fichier importé (liste d'inscrits d'un salon). | **Corrigé** : `lib/csv.ts` préfixe ces cellules d'une apostrophe (les numéros `+33…` et nombres négatifs restent intacts), test `lib/webhooks.test.ts`. |
| 6 | **faible** | Aucun en-tête de sécurité (CSP, HSTS, nosniff, anti-framing, Referrer-Policy). Pas de vulnérabilité directe (React échappe le HTML, les notes passent par DOMPurify), mais pas de filet contre une injection future ni contre le clickjacking. | **Corrigé** : `proxy.ts` pose sur chaque réponse une CSP avec nonce (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `frame-ancestors 'none'`, `form-action` limité à l'app et à Google, `connect-src 'self'`), HSTS un an, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. Vérifié sans erreur de console sur toutes les pages. |
| 7 | **faible** | Cookie `sb_me` (sélecteur d'utilisateur, uniquement en mode sans authentification) sans `httpOnly`. | **Corrigé** (`httpOnly: true`). |
| 8 | **informatif** | Nouveau point d'entrée public `/api/webhooks/granola` : signature Standard Webhooks (HMAC-SHA256, comparaison en temps constant, horodatage ≤ 5 min, corps ≤ 64 Ko, `note_id` validé par motif), réponse immédiate, traitement après réponse, aucune donnée du corps n'est écrite (la note est relue avec la clé API). Désactivé (503) tant que `GRANOLA_WEBHOOK_SECRET` n'est pas fourni. | Conçu ainsi, testé (`lib/webhooks.test.ts`). |

## 2. Primitives (faiblesses qui n'ont d'effet qu'avec un autre défaut)

- Les messages d'erreur des routes d'import renvoient `(e as Error).message` : pas de secret dedans, mais un libellé Prisma peut révéler un nom de table. Acceptable pour une app interne ; à surveiller si l'app s'ouvre.
- Les deux utilisateurs peuvent tout faire (export complet, suppression de comptes, fusion). C'est le modèle voulu ; l'`audit_log` et « Annuler » limitent l'impact d'une erreur, pas d'une compromission de compte. La MFA du compte Google Workspace est la vraie barrière : à activer côté Google Admin.
- `/api/gsync/<owner>?key=` : jeton aléatoire de 24 octets dans l'URL (nécessaire pour Apps Script), comparé en temps constant, régénérable dans Admin. Il n'expose que la liste de cold call de la personne (nom, compte, téléphone). Si un jeton fuit (historique de navigateur, logs), le régénérer.

## 3. Faits pour les propriétaires (hors du code)

1. **Client OAuth Google** à créer, secrets `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` à ajouter dans GitHub (README « Mise en place »). Tant que ce n'est pas fait, personne ne peut se connecter (comportement voulu depuis cette revue).
2. Vérifier dans **Google Admin** que la validation en deux étapes est imposée aux comptes `sbrain.io`.
3. Lancer `npm audit --omit=dev` à chaque lot (dépendances) ; Dependabot peut être activé sur le dépôt.
4. Azure : `httpsOnly`, TLS 1.2 minimum et FTPS désactivé sont dans le Bicep ; vérifier dans le portail que l'App Service n'a pas de *slot* ou de *Kudu/SCM* ouvert à d'autres identités que celle du déploiement.
5. Clés API tierces (Notion, FullEnrich, Granola webhook) uniquement dans le Key Vault, jamais dans les variables GitHub en clair ni dans le code : c'est déjà le cas, à maintenir.

## 4. Points examinés et écartés

- **Injection SQL** : tout passe par Prisma (requêtes paramétrées), aucune requête brute avec interpolation.
- **XSS** : React échappe tout ; le seul `dangerouslySetInnerHTML` (`NoteBody.tsx`) reçoit du HTML passé par DOMPurify (`style`, `script`, `iframe`, `form` interdits) ; les liens Markdown sont limités à `https`, `mailto`, `tel`.
- **SSRF** : aucun `fetch` vers une URL fournie par l'utilisateur ; les appels sortants vont à des hôtes fixes (Granola, Notion, FullEnrich, Google) avec les clés du serveur.
- **Secrets** : rien en dur, `.env*` ignorés par git, `data/` (export personnel) ignoré, tokens utilisateurs chiffrés AES-256-GCM avec une clé de 32 octets du Key Vault (`lib/crypto.ts`), échec explicite en production si la clé manque.
- **Chemins de fichiers** : l'import écrit un fichier temporaire au nom généré par le serveur ; les fichiers reçus sont lus en mémoire (SheetJS) avec limite de taille (25 Mo) et d'extension.
- **Désérialisation** : JSON uniquement (`JSON.parse`), validations Zod sur les notes, limites de taille sur les lots d'import (5 000 lignes).
- **`eval`, `child_process`, `new Function`** : absents du code applicatif.
- **CORS** : aucune en-tête CORS, donc aucune lecture inter-origine ; les cookies de session Auth.js sont `HttpOnly`, `Secure`, `SameSite=Lax`.
- **Mode debug / routes oubliées** : pas de route `/debug`, `/metrics` ni de page de test déployée ; `productionBrowserSourceMaps` désactivé par défaut.

## 5. Revue du 23 décembre 2026 (sécurité, UI, liens, temps de réponse)

Seconde passe après l'ajout de l'app Android (Capacitor), du passage de session (`/api/handoff`), de la dictée native et du bouton Granola. Aucun constat critique ni élevé. Corrections faites dans le code :

| # | Sévérité | Constat | État |
|---|---|---|---|
| 9 | moyenne | Une session restait valable 30 jours même si l'utilisateur était retiré de la table `users` (jeton relu seulement à la connexion). | **Corrigé** : utilisateur relu en base toutes les 15 min dans le callback `jwt` ; s'il n'existe plus, la session est invalidée. |
| 10 | moyenne | Webhook Granola : corps lu en entier avant la vérification des 64 Ko ; pas de protection contre le rejeu dans la fenêtre de 5 min. | **Corrigé** : `Content-Length` vérifié avant lecture, `webhook-id` déjà traités ignorés (10 min). |
| 11 | moyenne | Pas de limitation de débit sur les routes publiques (`/api/handoff`, `/api/gsync/*`, `/api/webhooks/*`). | **Corrigé** : 60 requêtes par minute et par adresse IP dans `proxy.ts` (429). |
| 12 | faible | Le garde laissait passer sans session tout chemin se terminant par une extension d'image ou de script. | **Corrigé** : seuls les fichiers à la racine de `/public` et sous `/icons`, `/party` sont servis sans session. |
| 13 | faible | `/api/gsync/[owner]` réécrivait tout le réglage (jetons compris) pour noter la date de lecture. | **Corrigé** : date de lecture dans une clé à part ; la route publique ne touche plus aux jetons. |
| 14 | faible | `SBCRM_USERS` pouvait réaffecter l'email d'un code existant une fois la base remplie. | **Corrigé** : variable utilisée seulement tant que la table `users` est vide. |
| 15 | faible | Admin › Listes de valeurs : `$queryRawUnsafe` avec colonne interpolée (liste blanche) et pas de `getMe()`. | **Corrigé** : `Prisma.sql` depuis une table constante, session vérifiée. |
| 16 | faible | `notionUrl` libre, LinkedIn/email sans format ; HTML de la migration Notion sans échappement de l'URL. | **Corrigé** : URL Notion/LinkedIn et email validés, `htmlEscape`, valeurs bornées, `authorCode` limité à BL/PM. |
| 17 | faible | Messages d'erreur Prisma renvoyés au navigateur à l'import ; fichier temporaire prévisible ; appel Notion sans délai ; contexte IA non borné. | **Corrigé** : messages génériques, suffixe aléatoire, `AbortSignal.timeout`, contexte tronqué. |
| 18 | faible | `xlsx` 0.18 (npm) avec deux avis sans correctif sur npm. | **Corrigé** : SheetJS 0.20.3 depuis `cdn.sheetjs.com`. Restent `mysql2`/`effect`, dépendances de l'outil `prisma` non utilisées à l'exécution (PostgreSQL). |
| 19 | faible | App Android : `allowBackup="true"`. | **Corrigé** : `allowBackup="false"`. |
| 20 | informatif | En-tête `x-powered-by`, images publiques sans `Cache-Control`. | **Corrigé**. |

Vérifications associées : crawl de toutes les pages sans erreur de console, 377 liens internes valides, contraste WCAG AA (axe-core) corrigé, JS initial réduit de 443 à 207 Ko compressés (éditeur chargé à la demande).
