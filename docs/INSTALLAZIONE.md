# Installare la web app di Quattrino sul proprio server

**Italiano** · [English](INSTALLAZIONE.en.md) · [Français](INSTALLAZIONE.fr.md) · [Español](INSTALLAZIONE.es.md) · [Deutsch](INSTALLAZIONE.de.md)

Con la web app i tuoi dati stanno in uno spazio che gestisci tu, e l'app Android può sincronizzarsi con quello.
Serve un po' di dimestichezza con i siti web. Se preferisci una strada più semplice, nell'app scegli **Google Drive**.

## Cosa serve
- un account [GitHub](https://github.com)
- un account [Cloudflare](https://dash.cloudflare.com) (basta il piano gratuito)
- un computer con [Python 3](https://www.python.org/downloads/)

## 1. Copia il progetto
Su GitHub apri il repository `marcogiannini/quattrino` e premi **Fork**.

## 2. Pubblica il sito
In Cloudflare: **Workers & Pages → Create → Pages → Import an existing Git repository**, poi scegli il tuo fork.

- Build command: `npm run build`
- Build output directory: `dist`
- Variabile `NODE_VERSION`: `22`

## 3. Crea il database
In Cloudflare: **Storage & databases → D1**, crea un database. Nella sua console esegui:

```sql
CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
```

Poi, nel progetto Pages: **Settings → Bindings → Add → D1 database**, nome della variabile `DB`, e scegli il database creato.

## 4. Imposta l'accesso
Scarica il file [`scripts/hash-password.py`](../scripts/hash-password.py) ed eseguilo:

```bash
python3 hash-password.py
```

(su Windows: `py hash-password.py`). Scegli una password di almeno 12 caratteri e copia il valore che compare.

Nel progetto Pages, **Settings → Variables and Secrets** (ambiente *Production*), aggiungi come *Secret*:

| Nome | Valore |
|---|---|
| `LOGIN_EMAIL` | la tua email |
| `LOGIN_HASH` | il valore copiato dallo script |
| `SESSION_SECRET` | almeno 32 caratteri casuali |

Infine vai in **Deployments** e rifai il deploy (**Retry deployment**).

Attiva anche la verifica in due passaggi sul tuo account Cloudflare.

## 5. Collega l'app Android
Nell'app: **Impostazioni → Sincronizzazione tra dispositivi → Il mio server**.
Scrivi l'indirizzo del sito (per esempio `https://tuo-progetto.pages.dev`), premi **Continua** e accedi con email e password.

## 6. Aggiorna la web app
Quando esce una versione nuova, apri il tuo fork su GitHub e premi **Sync fork → Update branch**: Cloudflare ripubblica il sito da solo. I dati restano nel database. Se il sito era già aperto, chiudilo e riaprilo.

Se usi le **persone**, aggiorna la web app e tutti i telefoni prima di creare la prima.

## Da sapere
I dati sul server non sono cifrati con una tua chiave: li protegge l'accesso al sito. Chi conosce le tue credenziali o entra nel tuo account Cloudflare può leggerli.
