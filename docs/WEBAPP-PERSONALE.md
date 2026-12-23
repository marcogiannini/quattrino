# Quattrino come web app personale

> Dalla 1.0.0, sui siti con accesso i dati si salvano direttamente sul server senza passphrase: quanto segue sulla cifratura vale solo per i siti senza login. Vedi il [README](../README.md).

Guida per mettere Quattrino online **solo per te**, usarlo da telefono e computer e non perdere i dati.

## Come funziona (in breve)

Quattrino è un sito *statico* (la sincronizzazione su un tuo server è facoltativa: vedi [SERVER-PERSONALE.md](SERVER-PERSONALE.md)): di base non ha server, database né account. La cartella `dist/` prodotta da `npm run build` contiene tutto, e va pubblicata su un hosting che serva file su **https**. I tuoi dati restano **nel browser di ciascun dispositivo** (IndexedDB): chi apre l'indirizzo vede un'app vuota, non i tuoi movimenti.

Conseguenze da conoscere:
- Ogni dispositivo (e ogni indirizzo web) ha i **propri** dati. Telefono e computer non si parlano da soli: serve la sincronizzazione (§5) o il backup su file.
- Se cambi indirizzo (per esempio passi da `nome.pages.dev` a un dominio tuo) i dati non si spostano: **esporta prima un backup** (Impostazioni → Esporta backup) e ripristinalo dall'altra parte.

## 1. Pubblicare il sito: Cloudflare Pages

È la strada più semplice e gratuita; si aggiorna da sola a ogni modifica che carichi su GitHub (come già fai con GitHub Desktop).

Passi (secondo la [guida Cloudflare per Vite](https://developers.cloudflare.com/pages/framework-guides/deploy-a-vite3-project/)):
1. Crea un account su Cloudflare (gratuito).
2. Dashboard → **Workers & Pages** → **Create application** → **Pages** → **Import an existing Git repository**.
3. Autorizza GitHub e scegli il repository `quattrino` (va bene anche privato).
4. Impostazioni di build: **Build command** `npm run build`, **Build output directory** `dist`.
5. **Save and Deploy**. Dopo il primo giro di build il sito è su `https://<nome-progetto>.pages.dev`.

Se la build fallisce per la versione di Node, nel progetto Pages vai in *Settings → Variables and Secrets* e aggiungi `NODE_VERSION` = `22` (nel repository c'è già un file `.nvmrc` con 22).

**Aggiornamenti**: ogni volta che fai *Commit* e *Push* su `main` con GitHub Desktop, Cloudflare ricostruisce e pubblica la nuova versione. Sui dispositivi la vecchia versione può restare visibile finché non chiudi e riapri l'app.

### Alternativa senza GitHub: caricamento diretto
1. Sul tuo computer: `npm install` e `npm run build`.
2. Dashboard → **Workers & Pages** → **Create application** → **Get started** → **Drag and drop your files**, dai un nome al progetto e trascina la cartella `dist`.
3. Per aggiornare: ricostruisci e carica di nuovo.

Limiti ([documentazione Cloudflare](https://developers.cloudflare.com/pages/get-started/direct-upload/)): un progetto creato così **non può passare poi a Git** (servirebbe un progetto nuovo) e il trascinamento accetta al massimo 1.000 file (Quattrino ne ha poche decine).

### Limiti del piano gratuito
Secondo la [pagina dei limiti di Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits): 500 build al mese, 20.000 file per sito, 25 MiB per file, 100 domini personalizzati per progetto. Per un uso personale è molto più di quanto serva. Una [rassegna di terze parti](https://flaviocopes.com/hosting-free-tiers/) (verificata a settembre 2026) indica anche che le richieste di file statici sono gratuite e senza limite: non è scritto nella pagina ufficiale che ho letto, quindi controlla i termini attuali se ti serve certezza.

### Altri hosting
Va bene qualsiasi hosting di file statici su https (Netlify, Vercel, un tuo server web): stessa build (`npm run build`) e stessa cartella (`dist`). Il piano gratuito di Vercel è riservato a uso personale non commerciale ([fonte](https://flaviocopes.com/hosting-free-tiers/)): per te va bene, ma non per un'attività.

## 2. Provarlo prima in locale
```
npm install
npm run build
npm run preview      # apre http://localhost:4173
```
Per provarlo dal telefono in casa: `npm run dev -- --host` (l'installazione come app e la sincronizzazione Google però richiedono https, quindi non funzionano su `http://192.168…`).

## 3. Installarlo come app
- **Android (Chrome)**: menu ⋮ → *Installa app* (o *Aggiungi a schermata Home*).
- **iPhone/iPad (Safari)**: tasto Condividi → *Aggiungi alla schermata Home*. Fallo: Safari può cancellare i dati dei siti che non apri per un po' di tempo, mentre le app aggiunte alla Home sono trattate diversamente. Fai comunque un backup ogni tanto.
- **Computer (Chrome o Edge)**: icona *Installa* nella barra dell'indirizzo, oppure menu → *Installa Quattrino*.

Aprila **due volte con la rete** prima di contare sull'uso offline.

## 4. Privacy
- I movimenti non lasciano il dispositivo, a meno che tu attivi la sincronizzazione (e in quel caso sono cifrati con la tua passphrase prima di partire).
- L'indirizzo del sito è però raggiungibile da chiunque lo conosca: vedrebbe solo l'app vuota. Se vuoi che nemmeno l'app sia raggiungibile, serve un servizio di accesso davanti al sito (per esempio Cloudflare Access): non l'ho verificato né configurato.
- Il browser salva i dati in chiaro sul dispositivo: proteggi il telefono/computer con blocco schermo e cifratura del disco.

## 5. Avere gli stessi dati su più dispositivi
Tre strade, dalla più semplice:
1. **Un solo dispositivo** (per esempio il telefono) e un backup ogni tanto: Impostazioni → *Esporta backup* (cifrato con passphrase) e conservalo dove vuoi.
2. **Backup in una cartella già sincronizzata** (Drive, iCloud, OneDrive, Dropbox, Syncthing) e *Unisci ai dati attuali* sull'altro dispositivo: nessuna configurazione, ma è manuale.
3. **Sincronizzazione automatica con Google Drive**: serve un tuo Client ID Google (vedi `README.md`, sezione "Attivare la sincronizzazione con Google Drive"); come origine autorizzata inserisci l'indirizzo esatto del tuo sito (`https://<nome-progetto>.pages.dev`). **Non è ancora stata provata con un account Google reale.** Con l'app in modalità "Testing" di Google i token scadono dopo 7 giorni.

**Prima di aggiornare**: con la 0.4 e successive i dati usano uno schema nuovo (3) che le versioni precedenti non leggono; aggiorna tutti i dispositivi prima di riattivare la sincronizzazione.

## 6. Cose da non dimenticare
- Fai un **backup** prima di cambiare indirizzo o dominio e dopo grandi importazioni.
- Per importare lo storico: Impostazioni → *Importa da CSV o Excel* (anteprima prima di confermare, nessun duplicato se ripeti l'importazione).

## Codice via email e recupero password (0.9.0)

1. Crea un account su resend.com con la **stessa email** di `LOGIN_EMAIL` (senza un dominio verificato Resend scrive solo a quella).
2. In *API Keys* crea una chiave con il solo permesso di invio.
3. In Cloudflare: progetto `quattrino` → Settings → Variables and Secrets → aggiungi il secret `RESEND_API_KEY` (Production), poi rifai il deploy.
4. Prima di uscire dai dispositivi già collegati, prova l'accesso da una finestra privata: deve arrivare il codice (guarda anche nello spam).

Se il codice non arriva e resti fuori, elimina il secret `RESEND_API_KEY` e rifai il deploy: si torna a email e password. Una password reimpostata via email vale finché non cambi `LOGIN_HASH`.

## Accesso con email e password (0.7.0)

Per chiudere l'intero sito (pagina e API) a chi non conosce le tue credenziali, senza Cloudflare Access e senza carta:

1. Crea l'hash della password (almeno 12 caratteri; non viene salvata né mostrata):
   `node scripts/hash-password.mjs` oppure `python3 scripts/hash-password.py`
2. Su Cloudflare, progetto Pages → Impostazioni → Variabili e segreti, aggiungi tre **segreti** (ambiente Produzione):
   - `LOGIN_EMAIL` — la tua email
   - `LOGIN_HASH` — il valore stampato dallo script
   - `SESSION_SECRET` — una stringa casuale di almeno 32 caratteri (es. `openssl rand -hex 24`)
3. Ridistribuisci il progetto (Distribuzioni → Riprova distribuzione).
4. Apri il sito: compare la schermata di accesso. Con credenziali sbagliate l'accesso non riesce; dopo 5 tentativi falliti l'indirizzo è bloccato per 15 minuti.

Dimenticata la password: crea un nuovo hash e sostituisci `LOGIN_HASH`; tutte le sessioni decadono. Per uscire da un dispositivo: Impostazioni → Esci.
