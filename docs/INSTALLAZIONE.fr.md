# Installer la web app Quattrino sur son propre serveur

[Italiano](INSTALLAZIONE.md) · [English](INSTALLAZIONE.en.md) · **Français** · [Español](INSTALLAZIONE.es.md) · [Deutsch](INSTALLAZIONE.de.md)

Avec la web app, vos données restent dans un espace que vous gérez, et l’application Android peut se synchroniser avec.
Il faut être un peu à l’aise avec les sites web. Pour faire plus simple, choisissez **Google Drive** dans l’application.

## Ce qu’il vous faut
- un compte [GitHub](https://github.com)
- un compte [Cloudflare](https://dash.cloudflare.com) (l’offre gratuite suffit)
- un ordinateur avec [Python 3](https://www.python.org/downloads/)

## 1. Copier le projet
Sur GitHub, ouvrez le dépôt `marcogiannini/quattrino` et appuyez sur **Fork**.

## 2. Publier le site
Dans Cloudflare : **Workers & Pages → Create → Pages → Import an existing Git repository**, puis choisissez votre fork.

- Build command: `npm run build`
- Build output directory: `dist`
- Variable `NODE_VERSION`: `22`

## 3. Créer la base de données
Dans Cloudflare : **Storage & databases → D1**, créez une base. Dans sa console, exécutez :

```sql
CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
```

Ensuite, dans le projet Pages : **Settings → Bindings → Add → D1 database**, nom de variable `DB`, et choisissez la base créée.

## 4. Configurer la connexion
Téléchargez [`scripts/hash-password.py`](../scripts/hash-password.py) et exécutez-le :

```bash
python3 hash-password.py
```

(sous Windows : `py hash-password.py`). Choisissez un mot de passe d’au moins 12 caractères et copiez la valeur affichée.

Dans le projet Pages, **Settings → Variables and Secrets** (environnement *Production*), ajoutez en tant que *Secret* :

| Nom | Valeur |
|---|---|
| `LOGIN_EMAIL` | votre e-mail |
| `LOGIN_HASH` | la valeur copiée du script |
| `SESSION_SECRET` | au moins 32 caractères aléatoires |

Enfin, allez dans **Deployments** et relancez le déploiement (**Retry deployment**).

Activez aussi la validation en deux étapes sur votre compte Cloudflare.

## 5. Relier l’application Android
Dans l’application : **Paramètres → Synchronisation entre appareils → Mon serveur**.
Saisissez l’adresse du site (par exemple `https://votre-projet.pages.dev`), appuyez sur **Continuer** et connectez-vous avec e-mail et mot de passe.

## 6. Mettre à jour la web app
Quand une nouvelle version sort, ouvrez votre fork sur GitHub et cliquez sur **Sync fork → Update branch** : Cloudflare republie le site tout seul. Les données restent dans la base. Si le site était déjà ouvert, fermez-le puis rouvrez-le.

Si vous utilisez les **personnes**, mettez à jour la web app et tous les téléphones avant de créer la première.

## À savoir
Les données du serveur ne sont pas chiffrées avec une clé à vous : c’est la connexion au site qui les protège. Toute personne qui connaît vos identifiants ou accède à votre compte Cloudflare peut les lire.
