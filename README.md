<p align="center"><img src="public/icon.svg" alt="Logo di Quattrino" width="128"></p>

# Quattrino

App per le spese personali. Funziona nel browser (installabile sulla schermata Home) e si può ospitare gratis su Cloudflare Pages, con accesso tramite email e password e gli stessi dati su ogni telefono e computer.

Versione attuale: **1.14.0** · [Novità](CHANGELOG.md)

L'obiettivo è gestire le spese su più dispositivi senza configurare nulla: si accede e si trovano i propri dati.

<p>
<img src="docs/img/accesso.png" alt="Accesso" width="240"> <img src="docs/img/panoramica.png" alt="Panoramica" width="240"> <img src="docs/img/movimenti.png" alt="Movimenti" width="240"> <img src="docs/img/statistiche.png" alt="Statistiche" width="240"> <img src="docs/img/scontrino.png" alt="Lettura di uno scontrino" width="240">
</p>

*Accesso, panoramica, movimenti, statistiche e lettura di uno scontrino, con dati inventati.*

## Quattrino per Android

È la versione di Quattrino come **app nativa per Android**: stesse funzioni e stesso aspetto della web app, nelle stesse cinque lingue. Funziona senza account e tiene i dati sul telefono; se vuoi, li sincronizza con la web app installata sul tuo server. La sincronizzazione con Google Drive è presente ma non ancora aperta a tutti.

**Dove scaricarla:** sul Google Play Store, per ora in **prova chiusa**, riservata a chi è nell’elenco dei tester.

1. Scrivi a [info@marcosbox.com](mailto:info@marcosbox.com) indicando l’indirizzo Google che usi sul telefono.
2. Dopo essere stato aggiunto, [aderisci al test](https://play.google.com/apps/testing/com.marcosbox.quattrino) e installa l’app dal Play Store.

Il codice è in [marcogiannini/quattrino-android](https://github.com/marcogiannini/quattrino-android).

*Quattrino is also a native Android app, currently in closed testing on Google Play: write to info@marcosbox.com to join.*

## Cosa fa

- Entrate e uscite con categorie predefinite e personalizzate, metodo di pagamento e nota.
- Inserimento rapido delle spese ripetute; spese ricorrenti settimanali, mensili o annuali.
- Budget mensili, generali o per categoria.
- Conti (contanti, banca, carta) con il loro saldo, e trasferimenti tra conti, che non contano come spesa.
- Scadenze dei prossimi 30 giorni, con quanto resta tolte le spese ricorrenti.
- Obiettivi di risparmio, con la cifra da mettere da parte ogni mese.
- Foto dello scontrino allegata al movimento (sui siti con accesso).
- **Sperimentale:** lettura dello scontrino da una foto, che compila importo, data, pagamento e negozio ([come funziona](#lettura-degli-scontrini-sperimentale)).
- Scorciatoia "Nuova spesa" tenendo premuta l'icona dell'app, sui sistemi che la supportano (Android; di norma non iPhone).
- Copie giornaliere sul server, da ripristinare in caso di errore.
- Categoria suggerita dalla nota, spese divise su più categorie, esportazione in Excel.
- Persone: in famiglia, con lo stesso accesso, si segna chi ha pagato ogni spesa, con filtro e statistiche per persona.
- Dividi il conto: quota a testa con mancia, o comitiva con chi ha pagato cosa e chi deve dare quanto a chi.
- Statistiche, riepilogo del mese, andamento di tutti gli anni e confronto tra 2, 3 o 4 anni, anche per una sola categoria.
- Importazione da CSV, Excel (`.xlsx`, `.xls`), OpenDocument (`.ods`, `.odt`) e QIF, anche più file insieme, con anteprima, scelta del conto, abbinamento delle categorie, controllo dei doppioni e annullamento dell'ultima importazione.
- Backup e ripristino su file (anche cifrato) ed esportazione dei movimenti in CSV, `.xlsx`, `.xls`, `.ods` e `.odt`.
- Blocco facoltativo dei dati sul dispositivo con passphrase.
- Interfaccia in italiano, inglese, francese, spagnolo e tedesco; tema scuro, chiaro o automatico.

## Come funziona

### Sul dispositivo
I dati stanno nel browser (IndexedDB), quindi l'app si apre e si usa anche senza rete. Sono in chiaro, a meno di attivare il blocco locale (Impostazioni), che li cifra con una passphrase.

### Sul server
Con l'accesso al sito attivo non c'è nulla da configurare: dopo il login i dati vanno al server e si ritrovano sugli altri dispositivi.

- Ogni dispositivo scrive **il proprio file** (lo stato completo, compresso) in un database Cloudflare D1 e legge quelli degli altri.
- I file vengono uniti record per record: per la stessa voce vince la modifica più recente; le cancellazioni si propagano. I conflitti si vedono in Impostazioni.
- L'invio parte circa un secondo dopo una modifica; l'app controlla le novità all'apertura, al ritorno in primo piano e ogni minuto. Senza rete invia al ritorno della connessione.

**Sul server i dati non sono cifrati con una chiave dell'utente**: li protegge l'accesso al sito. Chi conosce le credenziali o entra nell'account Cloudflare può leggerli.

### Copie giornaliere
Prima della prima modifica di ogni giorno il server mette da parte la versione precedente del file di ciascun dispositivo, per 30 giorni. Da Impostazioni si ripristina una copia (e il ripristino si può annullare finché l'app resta aperta). Il ripristino vale per tutti i dispositivi. Le date sono in ora UTC.

### Foto degli scontrini
Le foto vengono ridotte a JPEG (al massimo 600 KB) e salvate sul server a parte, fino a 5000. Senza rete restano sul dispositivo e partono dopo. **Non sono incluse nei backup su file né nel CSV**, e togliere una foto da un movimento non la cancella dal server (serve ai ripristini).

### Lettura degli scontrini (sperimentale)
In un nuovo movimento, «Leggi scontrino» compila importo, data, pagamento, negozio e categoria da una foto. **Controlla sempre i dati prima di salvare.**

- **È facoltativa.** La prima volta l'app chiede se scaricare il modello: circa 35 MB, una volta sola, da GitHub. Senza, tutto il resto funziona come prima. Si elimina da Impostazioni → Dati.
- **La foto si legge nel browser**, anche senza rete, e non va a servizi di lettura. Sui siti con accesso viene poi salvata come allegato del movimento, sul proprio server. Le scritte lette non si conservano.
- **Tempi:** da 4 a 9 secondi a foto con Chrome su un computer. Su telefoni e tablet non è ancora stata misurata, e su quelli meno recenti può volerci di più.
- **Risultati:** in una prova su 14 foto, 13 leggibili, il totale era giusto in tutte e 13. Sono poche: scontrini sbiaditi, stropicciati o molto lunghi possono dare errori.
- È pensata per gli scontrini italiani e le ricevute dei POS.

Usa il modello [PP-OCRv6](https://github.com/PaddlePaddle/PaddleOCR) con [ONNX Runtime Web](https://onnxruntime.ai), lo stesso modello dell'app Android.

### Accesso
- Email e password; la password è conservata solo come hash PBKDF2-SHA256.
- Sessione di 30 giorni; blocco di 15 minuti dopo 5 tentativi falliti dallo stesso indirizzo.
- Con il secret `RESEND_API_KEY`: codice via email sui dispositivi nuovi (ricordati per 90 giorni) e recupero della password. Chi controlla quella casella può cambiare la password, quindi va protetta. L'invio reale con Resend non è ancora stato collaudato.

### Senza il login
Su un sito senza accesso configurato la sincronizzazione va collegata a mano e **cifrata** con una passphrase (AES-256-GCM): sul proprio server con una chiave di accesso, oppure su Google Drive. La sincronizzazione con Drive non è mai stata provata con un account vero.

## Pubblicarla

Su Cloudflare Pages, collegato a questo repository:

1. Comando di build `npm run build`, cartella `dist`, variabile `NODE_VERSION=22`.
2. Crea un database D1, la tabella `files` e collegalo con il nome `DB` (le tabelle per copie e scontrini si creano da sole):
   ```sql
   CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
   ```
3. Aggiungi i secret (Production), poi rifai il deploy:
   - `LOGIN_EMAIL`: l'indirizzo con cui entrare;
   - `LOGIN_HASH`: si genera con `node scripts/hash-password.mjs` (o `scripts/hash-password.py`);
   - `SESSION_SECRET`: almeno 32 caratteri casuali;
   - `RESEND_API_KEY`: facoltativo. Senza un dominio verificato, l'account Resend deve avere la stessa email di `LOGIN_EMAIL`.
4. Attiva la verifica in due passaggi sull'account Cloudflare.

Dettagli: [`docs/WEBAPP-PERSONALE.md`](docs/WEBAPP-PERSONALE.md). Come semplice sito statico (senza `functions/`) funziona su qualsiasi hosting https, con i dati solo sul dispositivo o su Drive.

## Sviluppo

Serve Node.js 20 o superiore (provato con 22).

```bash
npm install
npm test          # test automatici
npm run build     # controllo dei tipi e build in dist/
npm run dev       # http://localhost:5173
```

`npm run dev` non esegue le funzioni del server: per provare login e sincronizzazione serve l'emulatore di Cloudflare (`wrangler pages dev`).

- `src/core/`: dati, unione, statistiche, importazione, cifratura, sincronizzazione
- `src/ui/`: interfaccia React
- `server/` e `functions/`: accesso e API per Cloudflare
- `tests/`: test (Vitest)

## Telefono e computer
Si usa la web app, da installare sulla schermata Home o dal browser. Per Android c’è anche l’[app nativa](#quattrino-per-android); l’app desktop sperimentale delle versioni precedenti è stata rimossa (resta nello storico di Git). Vedi [`docs/PUBBLICAZIONE-MOBILE.md`](docs/PUBBLICAZIONE-MOBILE.md) per gli store.

Per installare la web app su un proprio server c’è una guida in cinque lingue: [Italiano](docs/INSTALLAZIONE.md) · [English](docs/INSTALLAZIONE.en.md) · [Français](docs/INSTALLAZIONE.fr.md) · [Español](docs/INSTALLAZIONE.es.md) · [Deutsch](docs/INSTALLAZIONE.de.md).

## Sostieni il progetto

Se Quattrino ti è utile, puoi offrirmi un caffè su Ko-fi.

[![Sostienimi su Ko-fi](https://img.shields.io/badge/Ko--fi-Offrimi%20un%20caff%C3%A8-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/marcosbox)

## Licenza

Software libero: [GNU General Public License](LICENSE), versione 3 o successiva. Le licenze dei componenti di terze parti sono in [`THIRD-PARTY-LICENSES.md`](THIRD-PARTY-LICENSES.md).
