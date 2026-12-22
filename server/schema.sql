-- Tabella del server personale di Quattrino (Cloudflare D1). I dati sono già cifrati dal client.
CREATE TABLE IF NOT EXISTS files (
  name    TEXT PRIMARY KEY,
  data    BLOB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
