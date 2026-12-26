# Install the Quattrino web app on your own server

[Italiano](INSTALLAZIONE.md) · **English** · [Français](INSTALLAZIONE.fr.md) · [Español](INSTALLAZIONE.es.md) · [Deutsch](INSTALLAZIONE.de.md)

With the web app your data lives in a space you manage, and the Android app can sync with it.
You need to be a little familiar with websites. For something simpler, choose **Google Drive** in the app.

## What you need
- a [GitHub](https://github.com) account
- a [Cloudflare](https://dash.cloudflare.com) account (the free plan is enough)
- a computer with [Python 3](https://www.python.org/downloads/)

## 1. Copy the project
On GitHub open the `marcogiannini/quattrino` repository and press **Fork**.

## 2. Publish the site
In Cloudflare: **Workers & Pages → Create → Pages → Import an existing Git repository**, then choose your fork.

- Build command: `npm run build`
- Build output directory: `dist`
- `NODE_VERSION` variable: `22`

## 3. Create the database
In Cloudflare: **Storage & databases → D1**, create a database. In its console run:

```sql
CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
```

Then, in the Pages project: **Settings → Bindings → Add → D1 database**, variable name `DB`, and pick the database you created.

## 4. Set up the sign-in
Download [`scripts/hash-password.py`](../scripts/hash-password.py) and run it:

```bash
python3 hash-password.py
```

(on Windows: `py hash-password.py`). Choose a password of at least 12 characters and copy the value it prints.

In the Pages project, **Settings → Variables and Secrets** (*Production* environment), add as *Secret*:

| Name | Value |
|---|---|
| `LOGIN_EMAIL` | your email |
| `LOGIN_HASH` | the value copied from the script |
| `SESSION_SECRET` | at least 32 random characters |

Finally go to **Deployments** and deploy again (**Retry deployment**).

Also turn on two-step verification on your Cloudflare account.

## 5. Connect the Android app
In the app: **Settings → Sync across devices → My server**.
Type the site address (for example `https://your-project.pages.dev`), press **Continue** and sign in with email and password.

## 6. Update the web app
When a new version is out, open your fork on GitHub and press **Sync fork → Update branch**: Cloudflare republishes the site by itself. Your data stays in the database. If the site was already open, close it and open it again.

If you use **people**, update the web app and every phone before creating the first one.

## Good to know
Data on the server is not encrypted with a key of yours: the site sign-in protects it. Anyone who knows your credentials or gets into your Cloudflare account can read it.
