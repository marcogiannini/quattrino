# Die Quattrino-Web-App auf dem eigenen Server installieren

[Italiano](INSTALLAZIONE.md) · [English](INSTALLAZIONE.en.md) · [Français](INSTALLAZIONE.fr.md) · [Español](INSTALLAZIONE.es.md) · **Deutsch**

Mit der Web-App liegen deine Daten in einem Speicher, den du selbst verwaltest, und die Android-App kann sich damit synchronisieren.
Etwas Erfahrung mit Websites ist nötig. Einfacher geht es, wenn du in der App **Google Drive** wählst.

## Was du brauchst
- ein [GitHub](https://github.com)-Konto
- ein [Cloudflare](https://dash.cloudflare.com)-Konto (der kostenlose Tarif genügt)
- einen Computer mit [Python 3](https://www.python.org/downloads/)

## 1. Projekt kopieren
Öffne auf GitHub das Repository `marcogiannini/quattrino` und klicke auf **Fork**.

## 2. Website veröffentlichen
In Cloudflare: **Workers & Pages → Create → Pages → Import an existing Git repository**, dann wähle deinen Fork.

- Build command: `npm run build`
- Build output directory: `dist`
- Variable `NODE_VERSION`: `22`

## 3. Datenbank anlegen
In Cloudflare: **Storage & databases → D1**, lege eine Datenbank an. Führe in ihrer Konsole aus:

```sql
CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
```

Dann im Pages-Projekt: **Settings → Bindings → Add → D1 database**, Variablenname `DB`, und wähle die angelegte Datenbank.

## 4. Anmeldung einrichten
Lade [`scripts/hash-password.py`](../scripts/hash-password.py) herunter und führe es aus:

```bash
python3 hash-password.py
```

(unter Windows: `py hash-password.py`). Wähle ein Passwort mit mindestens 12 Zeichen und kopiere den ausgegebenen Wert.

Füge im Pages-Projekt unter **Settings → Variables and Secrets** (Umgebung *Production*) als *Secret* hinzu:

| Name | Wert |
|---|---|
| `LOGIN_EMAIL` | deine E-Mail |
| `LOGIN_HASH` | der aus dem Skript kopierte Wert |
| `SESSION_SECRET` | mindestens 32 zufällige Zeichen |

Gehe zuletzt zu **Deployments** und starte das Deployment neu (**Retry deployment**).

Aktiviere auch die Bestätigung in zwei Schritten für dein Cloudflare-Konto.

## 5. Android-App verbinden
In der App: **Einstellungen → Synchronisierung zwischen Geräten → Mein Server**.
Gib die Adresse der Website ein (zum Beispiel `https://dein-projekt.pages.dev`), tippe auf **Weiter** und melde dich mit E-Mail und Passwort an.

## 6. Die Web-App aktualisieren
Wenn eine neue Version erscheint, öffne deinen Fork auf GitHub und klicke auf **Sync fork → Update branch**: Cloudflare veröffentlicht die Website von selbst neu. Die Daten bleiben in der Datenbank. War die Website schon offen, schließe sie und öffne sie erneut.

Wenn ihr **Personen** nutzt, aktualisiert die Web-App und alle Handys, bevor ihr die erste anlegt.

## Gut zu wissen
Die Daten auf dem Server sind nicht mit einem eigenen Schlüssel verschlüsselt: Geschützt werden sie durch die Anmeldung. Wer deine Zugangsdaten kennt oder in dein Cloudflare-Konto gelangt, kann sie lesen.
