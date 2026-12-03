# LIFE 360 — PWA autonome (sans serveur, prête pour GitHub Pages)

Application de coaching de vie personnel 100 % locale sur ton téléphone (IndexedDB + Service Worker hors ligne), avec appels directs facultatifs à l'API Anthropic depuis le navigateur.

## Déploiement sur GitHub Pages (en 2 minutes, HTTPS gratuit)

Le workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) teste, compile et publie automatiquement la PWA à chaque `push` sur `main` (en détectant automatiquement le chemin `/<nom-du-depot>/`).

1. Crée un dépôt GitHub (ex. `life360`) et pousse tous les fichiers de ce dossier sur la branche `main`.
2. Dans GitHub : **Settings → Pages → Build and deployment → Source** → choisis **GitHub Actions**.
3. Attends ~1 minute (onglet **Actions** au vert), puis ouvre `https://<ton-compte>.github.io/<nom-du-depot>/` dans Chrome sur ton Pixel.
4. Menu Chrome → **« Installer l'application »**.
5. Dans **Réglages → Intelligence artificielle**, colle ta clé API Anthropic (`sk-ant-...`) et clique **« Tester la clé »**.

> **Note vie privée** : un dépôt GitHub Pages public ne contient que le code de l'application — **aucune donnée personnelle ni clé API** n'est dans le dépôt. Tes données et ta clé Anthropic restent uniquement dans l'IndexedDB de ton téléphone.

## Ce qui fonctionne sans serveur

- **Les 12 coachs** : Sport, Tabac, Corps (journal photo local avant/après), Nutrition (estimation calories sur photo), Sommeil, Écran (lecture de capture Bien-être numérique), Finance (projection & catégories), Secrétaire (RDV, promesses, tâches), Relations (cercle proche, anniversaires), Mental (journal privé), Apprentissage, Carrière.
- **Dictée vocale et analyse IA** : dictée en français, rangement automatique chez les bons coachs, clarifications, réouverture et réanalyse, mode hors ligne (sauvegarde en note).
- **Le Stratège** : conversation contextualisée, mode mains libres vocal, détection et suivi des décisions, briefing du jour, bilan hebdomadaire, Miroir mensuel.
- **Life Radar** : alertes déterministes gratuites affichées directement sur l'accueil avec actions « Fait » / « Ignorer » (mise en pause automatique après 3 « Ignorer »).
- **Confidentialité 100 % hors ligne** : code PIN local optionnel (PBKDF2-SHA-256 salé, temporisation après 5 échecs) qui verrouille l'app après inactivité et protège les espaces privés (Stratège, journal, dictées, mémoire, Miroir, photos, profil), même en mode avion. Le PIN verrouille l'interface mais ne chiffre pas les données stockées sur l'appareil.
- **Compatibilité V3** : export JSON au format LIFE 360 V3 (photos locales incluses) et import des sauvegardes V3 ou V2.
- **Robustesse** : stockage persistant demandé au navigateur, alerte si l'écriture locale échoue, nouvelles tentatives automatiques sur les erreurs transitoires de l'API (429/5xx/529), écran de secours avec export en cas d'erreur, politique de sécurité (CSP) limitant les connexions à l'app et à `api.anthropic.com`.

## Développement local

```bash
npm install
npm run dev       # serveur de développement local
npm run typecheck # vérification TypeScript stricte
npm test          # tests automatisés (stockage, PIN, IA, écrans)
npm run build     # compile dans dist/ (VITE_BASE=/mon-repo/ pour sous-dossier)
```
