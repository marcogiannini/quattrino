# Dati su un tuo server (accesso da ogni dispositivo)

> Dalla 1.0.0, sui siti con accesso i dati si salvano direttamente sul server senza passphrase: quanto segue sulla cifratura vale solo per i siti senza login. Vedi il [README](../README.md).

Con questa configurazione i tuoi dati stanno **sul tuo server** (Cloudflare, piano gratuito) e ogni telefono o computer li tiene allineati. Il server conserva **solo file cifrati sul dispositivo** con la tua passphrase: chi gestisce il server (anche tu, dal pannello Cloudflare) vede byte illeggibili.

> Se dimentichi la passphrase i dati sul server non si recuperano. Tieni sempre un backup (Impostazioni → Esporta backup).

## Come funziona
- Ogni dispositivo continua a lavorare **offline** sui propri dati locali; quando c'è rete li sincronizza col server (dopo ogni modifica, al ritorno online e quando riapri l'app).
- Il server è composto da una funzione Cloudflare (`functions/api`) e un database D1 (una tabella, `server/schema.sql`) nello **stesso progetto Pages** del sito: niente CORS e niente secondo indirizzo.
- L'accesso è protetto da una **chiave di accesso** (48 caratteri casuali) che inserisci su ogni dispositivo. Senza la chiave il server risponde 401; se la chiave non è configurata rifiuta tutto.

## Messa in opera (una volta sola)
**Serve il collegamento con GitHub** (come nella guida): la cartella `functions/` viene compilata da Cloudflare a ogni deploy da Git; il caricamento "trascina la cartella `dist`" pubblica solo il sito, senza l'API.

Dopo aver pubblicato il sito su Cloudflare Pages come in `WEBAPP-PERSONALE.md`:

1. **Crea il database**: Dashboard → Storage & Databases → **D1** → *Create database* (nome: `quattrino`).
2. Apri il database → **Console** → incolla il contenuto di `server/schema.sql` → *Execute*.
3. **Collegalo al progetto**: Workers & Pages → il tuo progetto → *Settings* → *Bindings* → *Add* → **D1 database** → nome della variabile `DB`, database `quattrino` → salva.
4. **Imposta la chiave**: *Settings* → *Variables and Secrets* → *Add* → tipo **Secret**, nome `ACCESS_KEY`, valore = una stringa casuale lunga (almeno 32 caratteri). Puoi generarla in app (Impostazioni → Sincronizzazione → "Genera una chiave") e copiarla qui, oppure usarne una tua.
5. **Ripubblica** (nuovo commit/push o *Retry deployment*): le variabili si applicano alle build successive.
6. In app: Impostazioni → Sincronizzazione → **Il mio server** → incolla la chiave → scegli la passphrase di cifratura → *Collega il server*. Sugli altri dispositivi: stessa chiave e **stessa passphrase**.

I passaggi sul pannello Cloudflare seguono la documentazione ufficiale di Pages Functions e D1 (bindings e secrets) ma **non li ho potuti provare su un tuo account**: se un nome di menu è cambiato, cerca "Bindings" e "Variables and secrets" nelle impostazioni del progetto.

## Cosa protegge e cosa no
- Protegge: lettura dei dati da parte di chi accede al server o al database; modifica non autorizzata (serve la chiave); il file cifrato è autenticato (AES-GCM), quindi alterazioni vengono rilevate.
- Non protegge: chi ha la chiave **e** la passphrase; un dispositivo compromesso; la perdita della passphrase. La chiave di accesso è salvata nel browser del dispositivo (non la passphrase, che va reinserita a ogni apertura).
- Il server non limita i tentativi sulla chiave: per questo deve essere casuale e lunga (192 bit se generata dall'app). Per più difesa puoi aggiungere regole di rate limiting o Cloudflare Access davanti a `/api/*` (non provato).
- App desktop: per ora la sincronizzazione col server è disponibile nella versione web/PWA.
