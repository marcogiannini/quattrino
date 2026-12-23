-- Tabella del server personale di Quattrino (Cloudflare D1). I dati sono già cifrati dal client.
CREATE TABLE IF NOT EXISTS files (
  name    TEXT PRIMARY KEY,
  data    BLOB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

-- Create automaticamente alla prima richiesta (non serve eseguirle a mano).
CREATE TABLE IF NOT EXISTS history (day TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (day, name));
CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, data BLOB NOT NULL);
