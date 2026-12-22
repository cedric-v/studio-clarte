# Onboarding d'un site client — guide pas à pas

Ce guide décrit tout ce qu'il faut mettre en place **par site client** pour que le
Studio Clarté fonctionne de bout en bout : connexion, génération de contenu,
previews et publication. À adapter selon le client.

---

## 0. Vue d'ensemble

```
Studio (votre Worker, compte webmaster)
   │  https://studio.<domaine-client>
   ▼
Contenu généré → branche draft/* + PR (repo GitHub du client)
   ▼
GitHub Actions (repo client) → build + preview Cloudflare Pages
   ▼
Validation dans Studio → squash & merge → prod (Actions, après tests)
Images → bucket R2 DU CLIENT (son compte, ses frais) via cdn.<domaine>
```

Le client héberge **tout** chez lui : son repo, ses builds, son bucket R2.
Vous ne payez que le Worker Studio.

---

## 1. Conventions de nommage

| Élément | Convention | Exemple (`client-a.ch`) |
|---|---|---|
| Sous-domaine studio | `studio.<domaine>` | `studio.client-a.ch` |
| Projet Cloudflare Pages | `<domaine sans TLD>` en tirets | `client-a-com` |
| Bucket R2 | `<domaine sans TLD>-media` | `client-a-media` |
| Domaine CDN R2 | `cdn.<domaine>` | `cdn.client-a.ch` |
| Repo GitHub | — | `client-org/client-a-site` |

---

## 2. Prérequis côté client

- [ ] Compte **Cloudflare** (le domaine du client doit y être géré)
- [ ] Repo **GitHub** du site, accessible en écriture
- [ ] *(recommandé)* **R2 activé** sur leur compte (images chez eux)

---

## 3. Projet Cloudflare Pages (previews)

**Si la prod est déjà déployée via Pages** (workflow Actions avec
`wrangler pages deploy --project-name=…`) → **réutilisez ce projet**, passez à l'étape 4.

Sinon, créez le projet **sur le compte du client** :

```bash
npx wrangler login                # en tant que client (ou via son API token)
npx wrangler pages project create client-a-com   # nom = convention ci-dessus
```

> Le nom du projet apparaît dans l'URL de preview : `preview-N.client-a-com.pages.dev`.

---

## 4. Workflow de preview (GitHub Actions)

**Dans le repo du client :**

1. Copier le template :
   ```bash
   # depuis le repo Studio, récupérer le fichier :
   curl -O https://raw.githubusercontent.com/cedric-v/studio-clarte/main/docs/preview-github-actions.yml
   mv preview-github-actions.yml .github/workflows/preview.yml
   ```
2. **Adapter** au besoin — le build de preview doit **refléter exactement le build de prod** :
   - même commande (ex. `ELEVENTY_ENV=prod npm run build`) et **mêmes secrets d'env** que le workflow de prod ;
   - même dossier de sortie (`_site`, `dist`…) ;
   - réutiliser le **même nom de projet Pages** que la prod (`--project-name=<projet existant>`) — les previews passent par l'alias de branche `preview-N.<projet>.pages.dev`, la prod n'est jamais touchée.
   - *(optionnel)* décommenter `npm test` pour les mêmes tests que la prod.
3. **Secrets / variables du repo** (GitHub → Settings → Secrets and variables → Actions) :
   - si la prod déploie déjà via Actions → `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` existent déjà ; sinon les créer (token **Pages: Edit**) ;
   - `CF_PAGES_PROJECT` : nom du projet (ou hardcoder `--project-name` dans le workflow).
4. **Merger le workflow sur `main` une fois.** Toutes les PR `draft/*` suivantes déclencheront la preview automatiquement.

   > ⚡ **Accélération** : le template fourni met en cache `node_modules` (clé = `package-lock.json` + version Node) — `npm ci` ne tourne que lorsque le lockfile change. Les previews suivantes partent d'un cache chaud (gain majeur). Des caches de build optionnels (`.eleventy-cache` / `.astro` / `node_modules/.vite`) sont fournis en commentaire, à décommenter si le build les utilise.

---

## 5. Opérations complexes sur Linux (GitHub Actions)

Pour les copies en volume, transformations Perl/Python, ou la génération de
nombreuses pages, le bouton **« 🛠️ Opération complexe »** du Studio envoie le
prompt au dépôt client. Le Worker ne lance aucun shell : le dépôt client reste
la frontière d'exécution.

Installer une fois le workflow dans le dépôt client :

```bash
mkdir -p .github/workflows .github/scripts
curl -o .github/workflows/studio-clarte-heavy.yml \
  https://raw.githubusercontent.com/cedric-v/studio-clarte/main/docs/heavy-operation-github-actions.yml
curl -o .github/scripts/studio-heavy-agent.mjs \
  https://raw.githubusercontent.com/cedric-v/studio-clarte/main/.github/scripts/studio-heavy-agent.mjs
git add .github/workflows/studio-clarte-heavy.yml .github/scripts/studio-heavy-agent.mjs
git commit -m "ci: enable Studio Clarté complex operations"
git push
```

Puis ajouter `OPENROUTER_API_KEY` dans **Settings → Secrets and variables →
Actions**. Par défaut, le workflow utilise le modèle DeepSeek via OpenRouter
(`deepseek/deepseek-v4-flash`). Pour appeler DeepSeek directement, définir aussi la
variable de dépôt `STUDIO_HEAVY_PROVIDER=deepseek`, le modèle
`STUDIO_HEAVY_MODEL=deepseek-chat`, et utiliser le secret `DEEPSEEK_API_KEY`.
Pour OpenAI Luna, définir `STUDIO_HEAVY_MODEL=openai/gpt-5.6-luna` et conserver
`OPENROUTER_API_KEY`. Le workflow utilise `ubuntu-latest`, Python et Perl
disponibles dans l'image Docker `node:26`, exécute les commandes de l'agent dans un
conteneur sans aucun secret, puis un second job, sur un runner neuf, pousse
`heavy/<request-id>` et ouvre une PR. Il ne fusionne jamais automatiquement. Le Studio affiche l'état,
permet d'arrêter un run et conserve les liens vers le run et la PR après un
rafraîchissement.

> **Contrôle humain** : relire le diff et les checks de la PR avant de merger.
> L'agent peut modifier plusieurs fichiers et exécuter des scripts dans le
> dépôt ; ne fournissez pas de données sensibles dans le prompt.

---

## 6. Stockage des images (R2 du client — recommandé)

Sans R2, les images sont commitées dans le repo (mode Git — fonctionne, mais
alourdit le repo). Le stockage R2 chez le client est le modèle recommandé :

**Côté client :**
1. Créer le bucket : R2 → **Create bucket** → `client-a-media`.
2. Domaine CDN : bucket → **Settings → Custom Domains** → `cdn.client-a.ch` + activer **Public access**.
3. Token scoped : **R2 → Overview → Account Details → Manage → API Tokens → Create Account API token** → permission **Object Read & Write** → **Apply to specific buckets only** → `client-a-media`.
4. Copier **Access Key ID** + **Secret Access Key** (le Secret n'est affiché qu'une fois) → transmettre au webmaster.

**Côté webmaster (Studio) :** les clés sont saisies dans ⚙️ Paramètres du site (coffre-fort chiffré, write-only) — jamais dans le code.

---

## 7. Configuration webmaster (Studio) — add a NEW client (no code change)

A brand-new client is added **purely via config vars** — the registry treats
any `SITE_OVERRIDES` entry whose id has no seed as a new site (`name`, `repo`,
`framework`, `cdnDomain`, optional `theme`). **A redeploy is required** (one
command: `npm run deploy`).

⚠️ **In the gitignored local `cloudflare.config.ts`** (NOT the dashboard — see the
⚠️ note in [`cloudflare.config.example.ts`](../cloudflare.config.example.ts): dashboard-only
plain vars are silently dropped by the next `cf deploy` because the
Workers Versions model bakes vars into each version). Edit `worker.env` (`bindings.text(...)`):

**`SITE_DOMAINS`** (JSON string):
```json
{ "client-a": "studio.client-a.ch", "instant-academie": "studio.instant-academie.com" }
```

**`SITE_OVERRIDES`** (JSON string):
```json
{
  "client-a": {
    "repo": "client-org/client-a-site",
    "cdnDomain": "https://cdn.client-a.ch",
    "r2AccountId": "<ACCOUNT-ID-CLIENT>",
    "r2Bucket": "client-a-media"
  },
  "instant-academie": {
    "name": "Instant Académie",
    "repo": "client-org/instant-academie",
    "framework": "eleventy",
    "cdnDomain": "https://cdn.instant-academie.com",
    "systemPromptAddon": "… directives propres au site …",
    "skillPaths": [".agents/skills/ajouter-offre/SKILL.studio.md"]
  }
}
```

> **Skills par site (optionnel)** : ajouter `skillPaths` (array de chemins
> repo-relative vers des fichiers `SKILL.md`, frontmatter `name` +
> `description`) à charger depuis **le repo du site** via l'API GitHub. Ils
> sont injectés dans les prompts **uniquement quand la demande utilisateur
> matche la description** (sémantique des skills d'agents CLI). Les autres
> sites ne sont pas affectés (défaut : `[]`). Voir `docs/architecture.md` →
> décision 11.

> If the client uses R2 storage (recommended), add `r2AccountId` / `r2Bucket`
> (step 5) and enter the client's keys in the site vault.

Puis :
- [ ] **Domaine custom** sur le Worker : `studio.client-a.ch` (Workers → studio-clarte → Domains & Routes).
- [ ] **OAuth GitHub** (si le client se connecte lui-même) : une OAuth App GitHub n'accepte qu'**une seule callback URL** — l'app globale ne fonctionne que sur le domaine de l'agence. Pour le self-login du client sur son sous-domaine : créer une **2ᵉ OAuth App** (callback `https://studio.client-a.ch/api/auth/callback`), puis saisir `OAUTH_GITHUB_CLIENT_ID` / `OAUTH_GITHUB_CLIENT_SECRET` dans le coffre-fort du site (⚙️ Paramètres, section « Connexion ») — sans changement de code depuis la v0.6 (résolution par site, fallback global).
- [ ] **Autorisation = accès au repo** (automatique) : à la connexion, le Studio vérifie que le compte GitHub peut accéder au repo du site (propriétaire ou collaborateur). Aucune liste à maintenir. ⚠️ Repo **privé** : au premier login, l'utilisateur doit accorder à l'OAuth App l'accès à ses repos privés ; repo d'**organisation** : l'admin de l'org doit approuver l'app (Settings de l'org → Third-party access).
- [ ] **Coffre-fort** du site : coller `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` du client (étape 5). Le client peut aussi y saisir sa **propre clé IA** (DeepSeek, OpenRouter, OpenAI, Gemini, Grok…), puis choisir son **fournisseur + modèle actifs** dans ⚙️ Paramètres.
  - **Aucun `GITHUB_PAT` à renseigner** : chaque contributeur se connecte avec son propre compte GitHub (OAuth), et les commits/PR/merges portent son nom automatiquement.

---

## 8. Test final

1. Ouvrir `https://studio.client-a.ch` → se connecter (ou basculer en Super-Admin).
2. Générer un contenu → « Fichiers concernés » : liste des fichiers générés (le contenu s'affiche au clic, avec le titre + l'URL de la page en en-tête).
3. « 👁️ Créer la pré-visualisation » → PR + build de preview lancés (~1-2 s). ⚡ Avec l'option « Pré-visualisation automatique » (cochée par défaut), le build démarre dès la génération — il est souvent déjà prêt quand vous avez fini de relire le contenu.
4. « Voir la Preview ↗ » apparaît → valider visuellement. Une seule page modifiée :
   le lien pointe **directement vers la page**. Plusieurs pages : une liste
   « Pages modifiées — accès direct » donne un lien direct vers chacune.
5. « 🚀 Valider & Fusionner en Prod » → squash & merge, puis le Studio **suit le déploiement** :
   « ⏳ Publication en cours… (checks qualité sur main) » → « ✅ Publié en production ! »
   si le déploiement réussit, ou « ⚠️ Publication échouée » si les checks qualité ne passent
   pas (contenu fusionné mais pas en ligne — corriger puis republier, ou rollback).

---

## Rappels de sécurité

- Les clés du client (R2, IA, OAuth GitHub) sont chiffrées en AES-256-GCM dans le coffre-fort write-only — **jamais** en clair, **jamais** dans le code, et le fallback global ne s'applique **qu'au site de l'agence**.
- Les clés IA de l'agence (secrets Worker) sont **refusées** dans le coffre-fort d'un site client (HTTP 403) : chaque client doit saisir ses **propres** clés (DeepSeek, OpenRouter, OpenAI, Gemini, Grok…) dans ⚙️ Paramètres — aucun frais API n'est payé à votre place.
- Le bucket R2 du client n'est accessible qu'avec **son** token scoped ; l'upload se fait en URL présignée temporaire.
- Aucun octet média ne transite par le Worker du webmaster (upload direct bucket → CDN client).
