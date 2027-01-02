# Registro delle modifiche

Il formato segue [Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e le versioni seguono il [versionamento semantico](https://semver.org/lang/it/).

## [1.15.1] — 2027-01-02

### Corretto

- «Leggi scontrino»: il nome del negozio non viene più preso dalle scritte di fianco allo scontrino, per esempio i tasti di una tastiera.

## [1.15.0] — 2027-01-01

### Aggiunto

- «Leggi scontrino»: una barra di avanzamento durante la lettura della foto e durante il download del modello.

### Compatibilità

- Il formato dei dati non cambia.

## [1.14.0] — 2026-12-30

### Aggiunto

- **Sperimentale:** «Leggi scontrino» in un nuovo movimento, come nell'app Android. Da una foto compila importo, data, pagamento, negozio e categoria, e avvisa se la spesa c'è già. I dati vanno controllati prima di salvare.
- La lettura avviene nel browser: la foto non va a servizi di lettura. Sui siti con accesso viene allegata al movimento, come le altre foto.
- Il modello (circa 35 MB con il motore) è facoltativo e si scarica da GitHub solo dopo la conferma. Si elimina da Impostazioni → Dati.
- Una scheda nella presentazione iniziale; chi usa già l'app la vede una volta sola.

### Modificato

- Grafica allineata all'app Android: caratteri, spaziature, pulsanti, elenchi, categorie, budget, ricorrenze e filtri.
- Statistiche: entrate in arancione e uscite in bianco (nero nel tema chiaro), come su Android. Prima i colori del grafico erano invertiti.
- Il punto delle migliaia compare anche sotto diecimila: 1.850,00 €.
- Per scegliere un file c'è un pulsante nella lingua dell'app, al posto del campo del browser.

### Corretto

- Su telefono, il campo del nome di una nuova categoria era troppo stretto per scriverci.

### Compatibilità

- Il formato dei dati non cambia.

## [1.13.0] — 2026-12-29

### Aggiunto

- Nuovo movimento: accanto a Uscita ed Entrata c'è «Trasferimento», per spostare soldi tra due conti.
- I trasferimenti compaiono nell'elenco dei movimenti e tra gli ultimi della Panoramica. Si cercano, si filtrano, si modificano, si eliminano e si possono ripristinare.

### Modificato

- Panoramica divisa in riquadri: mese, budget, conti e scadenze, ultimi movimenti, obiettivi. «Dividi il conto» e l'inserimento rapido stanno in una riga sola.
- Impostazioni raccolte in tre gruppi: I tuoi soldi, Dati e sicurezza, App.
- I «giroconti» si chiamano ora «trasferimenti» e non si aggiungono più dalle Impostazioni.

### Compatibilità

- Il formato dei dati non cambia: i trasferimenti già registrati compaiono da soli. Restano fuori da entrate, uscite, statistiche e budget.

## [1.12.0] — 2026-12-29

### Aggiunto

- Impostazioni → Informazioni: un link per sostenere il progetto su Ko-fi. È un collegamento semplice: nessuno script esterno, nessun dato inviato, nessuna funzione a pagamento.

### Compatibilità

- Il formato dei dati non cambia.

## [1.11.0] — 2026-12-28

### Aggiunto

- La ricerca nei Movimenti guarda tutti i mesi e mostra il totale trovato.
- Filtro per conto.
- «Duplica» su un movimento già registrato: ne apre una copia con la data di oggi.
- Toccando il nome del mese si scelgono direttamente mese e anno.
- Budget: scegliendo una categoria viene proposta la media degli ultimi tre mesi.
- Panoramica: i primi passi per chi comincia (prima spesa, conto, budget), finché non sono fatti o nascosti.

### Modificato

- Impostazioni divise in sezioni, invece di una pagina unica.
- Movimenti: i filtri stanno dietro un pulsante, che dice quanti sono attivi.
- Nuovo movimento: la data è subito sotto l'importo; metodo di pagamento e conto sono menu compatti.
- Statistiche divise in «Riepilogo» e «Confronti». «Confronta anni» sostituisce il vecchio riquadro con i soli due ultimi anni.

### Compatibilità

- Il formato dei dati non cambia.

## [1.10.0] — 2026-12-28

### Aggiunto

- Statistiche, «Tutti gli anni»: grafico ed elenco con entrate, uscite, differenza e variazione delle uscite sull'anno prima. Toccando un anno si apre il suo dettaglio.
- Statistiche, «Confronta anni»: da 2 a 4 anni mese per mese, per tutte le uscite o entrate o per una sola categoria, con le categorie cambiate di più.
- Con l'anno in corso il confronto si ferma a oggi per tutti gli anni; se uno dei due anni confrontati ha dati solo da un certo mese, parte da quel mese. Si può togliere la spunta e vedere gli anni interi.

### Modificato

- Con «Anno solare» le frecce scorrono gli anni. Il riepilogo del mese resta negli altri periodi.
- Scritte più grandi sotto i grafici nei telefoni.

### Compatibilità

- Il formato dei dati non cambia. Le nuove voci compaiono solo con movimenti di almeno due anni.

## [1.9.0] — 2026-12-28

### Aggiunto

- Importazione: scelta del conto a cui assegnare i movimenti. Se un QIF nomina un conto che esiste già, viene proposto quello; se ne contiene più d'uno, si sceglie per ciascuno. Un avviso segnala i movimenti precedenti alla data del saldo iniziale.
- Importazione di più file insieme (fino a 20), anche di banche diverse, con un solo riepilogo. Un file illeggibile non blocca gli altri.
- «Annulla ultima importazione»: elimina i movimenti dell'ultima importazione fatta su quel dispositivo, tranne quelli modificati dopo, e archivia le categorie create e rimaste vuote.

### Modificato

- I movimenti già presenti si riconoscono da data, tipo, importo, nota e conto, senza guardare la categoria, che può essere stata cambiata dopo l'importazione. Se manca la nota, la categoria indicata dal file conta ancora. Un movimento senza conto vale per qualsiasi conto.
- I giorni in comune tra due estratti dello stesso conto entrano una volta sola.
- «Trova doppioni» non segnala più voci uguali su conti diversi.

### Compatibilità

- Il formato dei dati non cambia: i dispositivi non aggiornati continuano a sincronizzarsi.

## [1.8.0] — 2026-12-28

### Aggiunto

- Importazione da QIF (GnuCash, HomeBank, Money Manager EX, Quicken…): spese, entrate, date, note e movimenti divisi su più categorie. I trasferimenti tra conti, i movimenti a zero e gli investimenti non vengono importati e sono contati nell'anteprima.
- Abbinamento delle categorie: per ogni categoria del file che Quattrino non conosce si sceglie dove mettere i movimenti. Per i QIF c'è già una proposta.
- Importazione ed esportazione in Excel 97-2003 (.xls), OpenDocument foglio (.ods) e OpenDocument testo (.odt), oltre a CSV e .xlsx.

### Modificato

- Un solo pulsante «Esporta movimenti», con la scelta del formato.

### Limiti

- Non si leggono i file .xls di Excel 5.0/95 e i file protetti da password.

## [1.7.0] — 2026-12-26

### Aggiunto

- Persone: chi usa Quattrino in famiglia con lo stesso accesso può segnare chi ha pagato ogni spesa, oppure «Famiglia». Ogni dispositivo ricorda chi lo usa; ci sono il filtro nei movimenti, il totale per persona nelle statistiche, l'assegnazione in blocco dei movimenti già registrati e la colonna «Persona» nelle esportazioni.
- Una scheda nel tutorial iniziale, mostrata una volta anche a chi usa già l'app.

### Compatibilità

- Il formato dei dati passa dal 4 al 5 solo quando si crea la prima persona. Da quel momento i dispositivi non aggiornati continuano a funzionare, ma non vedono le modifiche degli altri finché non si aggiornano.

## [1.6.2] — 2026-12-26

### Modificato

- Quando si attiva la sincronizzazione con passphrase, va scritta due volte per evitare errori di battitura.

## [1.6.1] — 2026-12-26

### Modificato

- Negli importi digitati, virgola e punto separano solo i decimali: le migliaia non si scrivono («1.234» non è più milleduecentotrentaquattro). L'importazione da CSV ed Excel legge ancora le migliaia.

## [1.6.0] — 2026-12-26

### Aggiunto

- Dividi il conto: quota a testa con mancia, oppure comitiva con nomi, spese e riepilogo di chi dà quanto a chi. Si registra solo la propria quota e il riepilogo si può condividere.
- Nei conflitti di sincronizzazione si vedono la versione tenuta e quella scartata, con le differenze evidenziate, e c'è «Ignora tutti».

## [1.5.0] — 2026-12-25

### Aggiunto

- Categoria suggerita dalla nota, imparata dai movimenti passati.
- Spese divise: uno scontrino ripartito su più categorie (un movimento per parte).
- Esportazione in Excel (.xlsx), oltre al CSV.

## [1.4.3] — 2026-12-25

### Modificato

- Nuova icona: la Q a grafico su sfondo arancione.

## [1.4.2] — 2026-12-25

### Novità

- Nelle Impostazioni, riquadro Informazioni con autore, email e blog.

## [1.4.1] — 2026-12-25

### Novità

- Nelle Impostazioni, rimando a Quattrino per Android.

## [1.4.0] — 2026-12-25

### Novità

- Interfaccia in francese, spagnolo e tedesco, oltre a italiano e inglese; anche pagina di accesso ed email con il codice.
- Importazione da CSV ed Excel con intestazioni nelle cinque lingue.
- Guida all’installazione sul proprio server nelle cinque lingue.

### Correzioni

- «Altro metodo» viene riconosciuto quando si reimporta un CSV.

## [1.3.0] — 2026-12-25

### Novità

- Tutorial al primo avvio, rivedibile dalle Impostazioni.
- Nel nuovo movimento si vedono le 8 categorie più usate; le altre si aprono con «Altro».

## [1.2.0] — 2026-12-24

### Novità

- Impostazioni → Doppioni: trova i movimenti identici e cancella solo quelli confermati.

## [1.1.1] — 2026-12-23

### Correzioni
- Su iPhone e iPad l’icona sulla schermata Home era una semplice "Q": aggiunte le icone PNG, raggiungibili anche prima dell’accesso.

## [1.1.0] — 2026-12-23

### Novità
- Copie giornaliere sul server per 30 giorni, con ripristino dall'app.
- Conti con saldo e giroconti; scadenze dei prossimi 30 giorni; obiettivi di risparmio.
- Foto dello scontrino (sui siti con accesso).
- Scorciatoia "Nuova spesa" sull'icona dell'app.

### Cambiamenti
- Schema dati 4: **tutti i dispositivi vanno aggiornati**; uno rimasto alla 1.0.0 non legge i dati nuovi finché non si ricarica.
- Rimossa l'app desktop (Tauri).

## [1.0.0] — 2026-12-23

### Cambiamenti
- Sui siti con accesso i dati si salvano direttamente sul server: nessuna passphrase e nessun collegamento da fare. Restano disponibili senza rete e partono appena torna.
- **Sicurezza:** sul server i dati non sono più cifrati con una passphrase (solo compressi). Chi accede al sito o all'account Cloudflare può leggerli.
- I file cifrati delle versioni precedenti restano sul server, ignorati; ogni dispositivo ripubblica i propri dati alla prima apertura.
- Senza accesso al sito, e con Google Drive, la cifratura con passphrase resta com'era.

 — 2026-12-23

### Novità
- La passphrase si scrive una volta per dispositivo: resta come chiave non estraibile e la sincronizzazione riparte da sola (non con il blocco locale attivo). Controllo automatico ogni minuto.
- Cambio della passphrase dall'app; "Ricomincia da questo dispositivo" se la vecchia è persa.
- Stato della sincronizzazione sempre visibile, avviso di nuova versione, promemoria del backup, invito a collegarsi su un dispositivo vuoto.
- Con `RESEND_API_KEY`: codice via email sui dispositivi nuovi (poi ricordati per 90 giorni) e recupero della password. Senza il secret restano spenti.
- Inserimento rapido delle spese frequenti, riepilogo del mese, confronto con l'anno precedente.

### Note di sicurezza
- Chi usa il browser sbloccato di un dispositivo collegato può sincronizzare senza conoscere la passphrase. "Disconnetti" o "Esci" fanno dimenticare la chiave.
- Con il recupero attivo, chi controlla la casella email può cambiare la password del sito e cancellare i file sul server; per leggerli serve comunque la passphrase.

 — 2026-12-22

### Novità
- Con l'accesso al sito attivo, per sincronizzare basta la passphrase: la chiave del server non serve più (resta per i siti senza login). Di conseguenza chi conosce email e password può scaricare o cancellare i file cifrati, ma non leggerli senza passphrase.

### Correzioni
- La sincronizzazione falliva sempre con il login attivo: l'app non inviava il cookie di accesso al server.
- Il messaggio sull'accesso Google scaduto non compare più con "Il mio server".
- Il service worker non conserva più le risposte di `/api` e `/__auth`.

## [0.7.1] — 2026-12-22

### Correzioni
- Il modulo di accesso rispondeva `forbidden` nei browser: con `Referrer-Policy: no-referrer` l'origine arriva come `null`. Ora il controllo usa `Sec-Fetch-Site` e la pagina di accesso usa `same-origin`. Provato con un browser vero (Chromium) sull'emulatore locale.

## [0.7.0] — 2026-12-22

### Novità
- **Accesso con email e password** per il sito su Cloudflare Pages (gratuito, senza Cloudflare Access): chi non ha effettuato l'accesso vede solo la schermata di login, sia per la pagina sia per le API. Sessione di 30 giorni in un cookie HttpOnly/Secure/SameSite=Strict firmato; la password è conservata solo come hash PBKDF2-SHA256; dopo 5 tentativi falliti l'indirizzo viene bloccato per 15 minuti. Pulsante "Esci" in Impostazioni. Si attiva impostando i secret `LOGIN_EMAIL`, `LOGIN_HASH` e `SESSION_SECRET`; senza nessuno dei tre la funzione è spenta, con configurazione parziale il sito si chiude. Hash della password: `scripts/hash-password.mjs` (o `.py`).

### Limiti noti
- È un'autenticazione scritta per questo progetto, non un servizio esterno collaudato. L'accesso resta in più rispetto alla chiave del server (`ACCESS_KEY`) e alla cifratura dei dati: la protezione è a più livelli.
- Le sessioni non si possono revocare una a una: cambiando la password o `SESSION_SECRET` decadono tutte. Il blocco dei tentativi è per indirizzo IP.
- L'app desktop non usa questo accesso (non ha la sincronizzazione col server).

### Verifiche eseguite
- 202 test automatici (15 nuovi per l'accesso), controllo dei tipi, build; prova end-to-end con l'emulatore di Cloudflare (Pages Functions + D1 locale): pagina e API chiuse senza sessione, accesso, cookie, blocco dopo i tentativi, uscita. **Non** ancora provato sul sito reale.

## [0.6.0] — 2026-11-30

### Novità
- **Dati sul tuo server**: nuova sincronizzazione "Il mio server" (Cloudflare Pages Functions + D1, piano gratuito) per avere gli stessi dati su ogni telefono e computer. Il server riceve solo file cifrati con la tua passphrase (AES-256-GCM) ed è protetto da una chiave di accesso; senza chiave configurata rifiuta tutto. Guida: `docs/SERVER-PERSONALE.md`. Google Drive resta disponibile come alternativa.
- **Blocco dei dati sul dispositivo** (facoltativo): con passphrase i dati nel browser non sono più in chiaro ma cifrati; schermata di sblocco con rallentamento dopo i tentativi errati, "Blocca ora" e blocco automatico dopo 5 minuti in secondo piano.
- **Intestazioni di sicurezza e CSP** per la versione web (`public/_headers`): niente script o risorse da altri siti oltre a Google (solo per la sincronizzazione Drive), nessun incorniciamento, nessun referrer, permessi del dispositivo disattivati.

### Sicurezza
- Importazione .xlsx: l'archivio viene controllato prima di decomprimerlo (massimo 500 file, 50 MB per file e 100 MB in totale dichiarati) contro le "zip bomb".
- Dipendenze: aggiornato vitest alla 5.1.2; `npm audit` non segnala più vulnerabilità (prima 3, solo strumenti di sviluppo). La CI ora fallisce su vulnerabilità di livello alto.
- CI con permessi minimi di sola lettura; credenziali Git non conservate nei job; Dependabot settimanale per npm, Cargo e GitHub Actions. App desktop: CSP più restrittiva (`object-src`, `base-uri`, `form-action`).

### Limiti noti
- Il blocco locale protegge i dati salvati dal browser, non una persona che usa l'app già sbloccata né un dispositivo con malware; passphrase persa = dati locali persi (resta il backup). Le copie in chiaro scritte prima di attivare il blocco possono restare per un po' nei file temporanei del browser.
- Le azioni di GitHub non sono ancora fissate a un hash di commit (non ho potuto leggerli da qui); Dependabot le aggiorna.
- Sincronizzazione col server e blocco: provati con test automatici e con una prova nel browser (blocco/sblocco, CSP); **non** provato il server su un account Cloudflare reale né la sincronizzazione Google Drive reale.
- La sincronizzazione col server non è ancora nell'app desktop.

### Verifiche eseguite
- 187 test automatici (11 nuovi: server, sincronizzazione tra due dispositivi tramite l'API, blocco cifrato, limiti zip), controllo dei tipi, build; prova nel browser con CSP applicata: nessuna violazione, blocco e sblocco funzionanti.

## [0.5.0] — 2026-11-30

### Novità
- **Importazione da Excel (.xlsx)**, oltre al CSV, da Impostazioni → *Importa da CSV o Excel*. Il file si legge sul dispositivo (non viene inviato da nessuna parte). Se il file ha più fogli puoi sceglierne uno (si parte dal primo che contiene una tabella riconoscibile); titoli e saldi sopra la tabella vengono saltati e le colonne "Data", "Importo", "Categoria", "Nota", "Pagamento" si riconoscono dalle intestazioni, in italiano e inglese. Le date di Excel non si spostano di giorno col fuso orario. Anteprima, segnalazione delle righe non valide e salto dei duplicati sono gli stessi del CSV.
- Il vecchio formato **.xls** non è supportato: l'app spiega come risalvarlo come .xlsx.
- Guida per la web app personale: `docs/WEBAPP-PERSONALE.md`.

### Cambiato
- Elenco delle categorie in Impostazioni ripiegabile e senza colori (coerente col design); pulsante di scelta file più leggibile.
- Icona dell'app e colori di barra/splash in nero e arancione (anche per l'app desktop).
- Il lettore Excel è un pezzo separato che si scarica solo quando serve (e a riposo, per funzionare offline dopo la prima volta): l'app di base non è diventata più pesante.

### Limiti noti
- Le colonne "Entrate" e "Uscite" separate (invece di un'unica colonna con segno) non sono ancora riconosciute.
- Formule: si legge il valore salvato nel file. Fogli protetti da password non sono leggibili.
- Provato con file creati da Excel/LibreOffice-compatibili generati in laboratorio (openpyxl e un generatore di prova), non con estratti conto reali di banche.

### Verifiche eseguite
- 176 test automatici (5 nuovi sull'xlsx), controllo dei tipi, build; prova nel browser con un file a 2 fogli, titolo sopra la tabella e fuso orario di Los Angeles.

## [0.4.0] — 2026-11-30

### Novità
- **Tipologie di pagamento**: contanti, carta di debito, carta di credito, bonifico, addebito diretto, portafoglio digitale, altro. Si scelgono (facoltativamente) quando registri un movimento o una spesa ricorrente; per i nuovi movimenti viene proposto l'ultimo metodo usato. Compaiono nell'elenco, si possono usare come filtro, sono nel CSV esportato (colonna "Pagamento", riconosciuta anche in importazione) e nelle statistiche ("Per metodo di pagamento").
- **31 categorie predefinite** (prima 9): 24 per le uscite (ristoranti e bar, auto e carburante, telefono e internet, abbigliamento, abbonamenti, viaggi, istruzione, figli, animali, assicurazioni, tasse, banca e commissioni, tecnologia…) e 7 per le entrate (bonus, rimborsi, investimenti, vendite, regali ricevuti…). Con icona e nome tradotti in italiano e inglese. Chi aggiorna le riceve automaticamente: le categorie e le scelte già fatte (rinomine, archiviazioni) restano com'erano.
- **Scelta rapida della categoria**: griglia con icone invece del menu a tendina; compaiono prima le più usate.

### Cambiato
- **Design "Notte"**: nero, bianco e arancione (Archivo). Tema scuro (predefinito), chiaro o come il dispositivo, da Impostazioni → Aspetto. Il saldo del mese è il numero grande della Home; il budget è una barra che passa dal bianco all'arancione quando ti avvicini al limite, a righe oltre il limite (e lo dice anche a parole).
- **Leggibilità e uso**: testo e pulsanti più grandi (almeno 48 px), importo grande nella scheda di inserimento, "Oggi"/"Ieri" per la data, riga dei movimenti con metodo di pagamento, conteggio dei movimenti filtrati.
- **Computer**: menu laterale con pulsante "Aggiungi movimento", Home a due colonne, scorciatoia da tastiera **N** per un nuovo movimento.

### Compatibilità
- Schema dei dati 3. Le versioni 0.3 e precedenti **non riescono a leggere** i dati sincronizzati dalla 0.4: aggiorna l'app su tutti i dispositivi prima di riattivare la sincronizzazione. I dati salvati sul dispositivo vengono migrati automaticamente, senza perdite. I backup di versioni precedenti si ripristinano normalmente.

### Verifiche eseguite
- 171 test automatici, controllo dei tipi, build, 2 suite end-to-end, screenshot mobile e desktop in scuro e chiaro. Non verificato su telefoni reali né con la sincronizzazione Google Drive reale.

## [0.3.0] — 2026-11-30

### Cambiato
- **Nuovo aspetto**: palette "patina di rame" (verdigris su carta fredda, tema scuro coordinato), caratteri Bricolage Grotesque (titoli e importi) e Figtree (testo), inclusi nell'app e quindi funzionanti offline.
- **Home**: un anello a bordo zigrinato, come una moneta, mostra quanta parte del budget totale (o delle entrate, se non c'è un budget) hai già speso; al centro il saldo del mese. L'anello vira ad ambra e rosso quando ti avvicini o superi il limite; il valore è leggibile anche a screen reader.
- Movimenti raggruppati in un unico pannello con righe separate da filetti, invece di una scheda per riga; icone di categoria in tessere arrotondate; indicatore sul menu attivo; pulsante "+" con alone.
- Nessuna modifica ai dati o alla sincronizzazione.

### Verifiche eseguite
- 163 test, controllo dei tipi, build, 2 suite end-to-end, screenshot mobile/desktop in chiaro e scuro. Non verificato su telefoni reali.

## [0.2.1] — 2026-11-30

### Cambiato
- **Icone vettoriali (Lucide) al posto delle emoji** per navigazione, categorie predefinite, budget, pulsanti e indicatori. Hanno lo stesso aspetto su Windows, macOS, Linux, Android e iOS, seguono il colore della categoria e sono incluse nell'app (nessun download, funzionano offline). Licenza ISC: testo in `THIRD-PARTY-LICENSES.md`.
- Le categorie create da te con un'emoji scelta la mantengono; quelle con l'icona di default mostrano l'icona "etichetta". I dati salvati non cambiano: nessuna modifica allo schema, nessuna migrazione, la sincronizzazione con la 0.2.0 resta compatibile.
- Nelle liste a tendina (categoria, budget) non compaiono più le emoji delle categorie predefinite, perché i menu non possono mostrare icone vettoriali.
- Nell'elenco delle categorie in Impostazioni l'icona è ora in un cerchio colorato, come nel resto dell'app.
- Icona "ricevuta con €" per Movimenti e per "Totale uscite" (invece di quella con il simbolo del dollaro).

### Verifiche eseguite
- 163 test automatici (5 nuovi sulle icone), controllo dei tipi e build di produzione.
- Prova nel browser: le 13 verifiche della 0.1.0 e le 19 della 0.2.0 senza regressioni; controllo visivo su telefono delle schermate Panoramica e Impostazioni.

### Non verificato
- Aspetto delle icone nel tema scuro e su telefoni reali; app desktop su Windows e macOS (invariato rispetto alla 0.2.0).

## [0.2.0] — 2026-11-15

### Aggiunto
- **Spese ricorrenti** (Impostazioni → Spese ricorrenti): entrate o uscite che si ripetono ogni settimana, mese o anno, con data di fine facoltativa. I movimenti vengono creati da soli a ogni scadenza, anche per le date passate se apri l'app dopo un po' (con anteprima di quanti ne verranno creati). Il giorno 31 si adatta ai mesi corti. I movimenti generati sono normali: si possono modificare o eliminare, e un'occorrenza eliminata non torna. Modificare importo, categoria o nota di una ricorrenza vale solo per le scadenze future.
- **Importazione da CSV** (Impostazioni → Importa da CSV): legge file con `;`, `,` o tabulazione, UTF-8 o Windows-1252, intestazioni italiane o inglesi, date `gg/mm/aaaa`, `mm/gg/aaaa` o ISO, importi con segno. Mostra un'anteprima con le righe non valide (numero di riga e motivo), permette di creare le categorie mancanti o usare "Altre spese/entrate" e salta i movimenti già presenti, quindi reimportare lo stesso file non crea doppioni. I file esportati da Quattrino si reimportano identici.
- **Interfaccia in inglese** con scelta della lingua in Impostazioni (Italiano / English). Alla prima apertura segue la lingua del browser o del sistema. Date, numeri, categorie predefinite, messaggi d'errore ed esportazione CSV seguono la lingua scelta. La lingua è un'impostazione sincronizzata: vale per tutti i tuoi dispositivi.
- 41 nuovi test automatici (158 in totale): ricorrenze, migrazione, import CSV, traduzioni e interfaccia in inglese.

### Cambiato
- **Release desktop**: oltre agli installer Windows (`.msi`, `.exe`), macOS (`.dmg`) e Linux (`.AppImage`, `.deb`, `.rpm`), la release include un **zip portatile per Windows** (solo `Quattrino.exe`, senza installazione). Rimossa la pubblicazione automatica su GitHub Pages (workflow `deploy.yml`): chi vuole la versione web la pubblica su un hosting a scelta (vedi README).
- **Schema dei dati 1 → 2** (nuova tabella delle ricorrenze). I dati della 0.1.x si migrano da soli all'apertura e i vecchi backup si leggono ancora.
- Dopo l'aggiornamento, i backup esportati sono nel formato nuovo: **le versioni 0.1.x non li leggono** (lo segnalano come "versione più recente").

### Da sapere
- Con la sincronizzazione Google Drive attiva **aggiorna tutti i dispositivi alla 0.2.0**: un dispositivo 0.1.x non legge i file della 0.2.0 e lo segnala senza rovinarli.
- Frequenza e prima scadenza di una ricorrenza non si modificano dopo la creazione (per cambiarle: elimina e ricrea). Eliminare una ricorrenza non elimina i movimenti già creati.
- Il formato delle date nell'importazione si sceglie a mano (giorno/mese o mese/giorno): non viene indovinato.
- L'importazione non riconosce formati bancari con importi in colonne separate "Dare/Avere" né più valute.

### Limiti noti (invariati dalla 0.1.0)
- L'app desktop non sincronizza con Google Drive; Android e iOS non hanno ancora app dedicate; una sola valuta per volta; token Google e passphrase solo in memoria; l'uso offline della web app parte dalla seconda apertura con la rete.
- Nessuna notifica di budget.

### Verifiche eseguite
- 158 test automatici, controllo dei tipi e build di produzione.
- Prova nel browser (Chromium, telefono): le 13 verifiche della 0.1.0 (nessuna regressione) e 19 nuove: creazione di una ricorrenza con anteprima, nessun doppione dopo il ricaricamento, importazione di un CSV Windows-1252 con una riga errata, secondo import senza duplicati, cambio lingua persistente, errori di validazione in inglese, lingua iniziale dal browser.
- App desktop 0.2.0 compilata e avviata su **Linux**.

### Non verificato
- Importazione di estratti conto reali di banche o carte (provato solo con file di prova).
- Sincronizzazione reale tra dispositivi con ricorrenze (provata con cloud simulato e con unioni tra registri nei test).
- App desktop su **Windows e macOS**, installer prodotti da GitHub Actions, finestre di salvataggio native.
- Traduzione rivista da una persona madrelingua inglese; screen reader.

## [0.1.0] — 2026-11-15

Prima versione pubblica (anteprima).

### Aggiunto
- **Movimenti**: registrazione, modifica ed eliminazione (con "Annulla") di entrate e uscite con importo, categoria, data e nota. Gli importi accettano i formati usuali (`12,50`, `1.234,56`, `1,234.56`) e sono memorizzati in centesimi interi.
- **Categorie**: nove categorie predefinite (Alimentari, Trasporti, Casa, Salute, Svago, Utenze, Altre spese, Stipendio, Altre entrate), categorie personalizzate, rinomina e archiviazione senza perdere lo storico.
- **Statistiche**: totali di entrate e uscite, grafico mensile entrate/uscite, ripartizione per categoria; periodi: mese, ultimi 3/6/12 mesi, anno solare.
- **Budget**: limiti mensili per categoria e complessivo, con stato "in linea", "vicino al limite" (dall'80%) e "superato", espresso anche a parole.
- **Ricerca e filtri** sui movimenti; esportazione **CSV** compatibile con Excel italiano.
- **Uso offline**: i dati risiedono sul dispositivo e l'app funziona senza rete; installabile come web app (PWA).
- **Backup e ripristino su file**, cifrabile con passphrase; ripristino per unione o sostitutivo.
- **Sincronizzazione cifrata con Google Drive** (solo versione web): cifratura end-to-end (PBKDF2 → AES-256-GCM), un file per dispositivo nella cartella privata dell'app (`drive.appdata`), unione automatica dei conflitti con registro e possibilità di ripristinare la versione scartata.
- **App web** pubblicabile su qualsiasi hosting statico, anche in una sottocartella.
- **App desktop** (Tauri 2) per Windows, macOS e Linux, con installer prodotti da GitHub Actions al momento di un tag di versione.
- Interfaccia in italiano, tema chiaro/scuro automatico, layout per telefono e desktop.
- Suite di 117 test automatici e controllo automatico (test e build) a ogni push.

### Limiti noti
- **L'app desktop non sincronizza con Google Drive**: l'accesso di Google non funziona dentro la finestra dell'app e il flusso nativo non è ancora collegato. Si può usare il backup su file in una cartella sincronizzata da un altro servizio.
- Le app per **Android e iOS** non sono ancora incluse (la versione web si può installare sul telefono).
- Il Client ID Google, il progetto Google Cloud e la verifica dell'app sono a carico di chi pubblica l'app; in modalità "Testing" di Google i token scadono dopo 7 giorni.
- Se si perde la passphrase, i dati sul cloud non sono recuperabili (quelli sul dispositivo restano).
- La risoluzione dei conflitti lavora sul singolo record: se due dispositivi cambiano campi diversi dello stesso movimento, vince la modifica più recente (l'altra è recuperabile dal registro conflitti).
- Token Google e passphrase restano solo in memoria: dopo un riavvio vanno reinseriti.
- Una sola valuta per volta, senza conversione degli importi; testi disponibili solo in italiano.
- Nessuna gestione di spese ricorrenti, importazione da CSV o notifiche. *(ricorrenze, import CSV e inglese sono arrivati nella 0.2.0)*
- L'uso offline della web app parte dalla seconda apertura con la rete.

### Verifiche eseguite
- 117 test automatici, controllo dei tipi e build di produzione.
- Prova nel browser (Chromium, telefono e desktop): inserimento, modifica, eliminazione con annulla, budget, categorie, statistiche, persistenza dopo ricarica, uso e riapertura offline, funzionamento da una sottocartella.
- App desktop compilata e avviata su **Linux**.

### Non verificato
- Qualsiasi chiamata reale a Google Drive (l'adattatore è provato solo con risposte simulate).
- App desktop su **Windows e macOS**, installazione dai pacchetti e finestre di salvataggio native.
- Screen reader, grandi volumi di dati, Safari in navigazione privata, tema scuro e schermata Impostazioni su telefoni reali.

[0.2.1]: https://github.com/OWNER/quattrino/releases/tag/v0.2.1
[0.2.0]: https://github.com/OWNER/quattrino/releases/tag/v0.2.0
[0.1.0]: https://github.com/OWNER/quattrino/releases/tag/v0.1.0
