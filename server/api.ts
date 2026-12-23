/**
 * API del server personale (Cloudflare Pages Functions + D1). Conserva soltanto i file CIFRATI dal
 * client (il server non conosce la passphrase e non può leggerli). Si accede in uno di due modi:
 *   - con la sessione del sito (accesso con email e password, vedi auth.ts);
 *   - con una chiave segreta, se il login non è attivo: Authorization: Bearer <ACCESS_KEY>
 * Senza sessione e senza una ACCESS_KEY abbastanza lunga il server rifiuta tutto (fail closed).
 */

import { sameOrigin } from './auth';

export interface FileRow {
  name: string;
  version: number;
}

export interface FileTable {
  list(): Promise<FileRow[]>;
  get(name: string): Promise<Uint8Array | null>;
  put(name: string, data: Uint8Array): Promise<void>;
  remove(name: string): Promise<void>;
  count(): Promise<number>;
}

export interface HistoryRow {
  day: string;
  name: string;
}
export interface HistoryTable {
  list(): Promise<HistoryRow[]>;
  get(day: string, name: string): Promise<Uint8Array | null>;
}
export interface ReceiptTable {
  get(id: string): Promise<Uint8Array | null>;
  put(id: string, data: Uint8Array): Promise<void>;
  count(): Promise<number>;
}

export interface ApiEnv {
  files: FileTable;
  history?: HistoryTable;
  receipts?: ReceiptTable;
  accessKey: string | undefined;
  /** La richiesta porta una sessione valida (verificata da chi chiama). */
  session?: boolean;
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES = 200;
export const MIN_KEY_LENGTH = 32;
export const HISTORY_DAYS = 30;
export const MAX_RECEIPT_BYTES = 700 * 1024;
export const MAX_RECEIPTS = 5000;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
const fail = (status: number, error: string): Response => json({ error }, status);
const binary = (data: Uint8Array, type: string): Response => new Response(data as BodyInit, { headers: { ...HEADERS, 'Content-Type': type } });

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

/** Confronto a tempo costante (si confrontano gli hash, di lunghezza fissa). */
export async function keyMatches(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function handleApi(request: Request, env: ApiEnv): Promise<Response> {
  if (env.session) {
    // Il cookie viaggia da solo: le modifiche si accettano unicamente dal nostro sito.
    if (request.method !== 'GET' && !sameOrigin(request)) return fail(403, 'forbidden');
  } else {
    if (!env.accessKey || env.accessKey.length < MIN_KEY_LENGTH) return fail(503, 'server-not-configured');
    const auth = request.headers.get('Authorization') ?? '';
    const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!given || !(await keyMatches(given, env.accessKey))) return fail(401, 'unauthorized');
  }

  const url = new URL(request.url);

  const h = /^\/api\/history(?:\/(\d{4}-\d{2}-\d{2})\/([A-Za-z0-9._-]{1,100}))?\/?$/.exec(url.pathname);
  if (h && env.history) {
    if (request.method !== 'GET') return fail(405, 'method-not-allowed');
    if (!h[1]) return json({ copies: await env.history.list() });
    const data = await env.history.get(h[1], h[2]!);
    return data ? binary(data, 'application/octet-stream') : fail(404, 'not-found');
  }

  const r = /^\/api\/receipts\/([A-Za-z0-9_-]{8,100})$/.exec(url.pathname);
  if (r && env.receipts) {
    const id = r[1]!;
    if (request.method === 'GET') {
      const data = await env.receipts.get(id);
      return data ? binary(data, 'image/jpeg') : fail(404, 'not-found');
    }
    if (request.method !== 'PUT') return fail(405, 'method-not-allowed');
    if (Number(request.headers.get('Content-Length') ?? '0') > MAX_RECEIPT_BYTES) return fail(413, 'too-large');
    const data = new Uint8Array(await request.arrayBuffer());
    if (data.length > MAX_RECEIPT_BYTES) return fail(413, 'too-large');
    // Solo immagini JPEG: è quello che produce l'app.
    if (data[0] !== 0xff || data[1] !== 0xd8) return fail(400, 'not-jpeg');
    if (!(await env.receipts.get(id)) && (await env.receipts.count()) >= MAX_RECEIPTS) return fail(413, 'too-many-files');
    await env.receipts.put(id, data);
    return json({ ok: true });
  }

  const m = /^\/api\/files(?:\/([^/]*))?\/?$/.exec(url.pathname);
  if (!m) return fail(404, 'not-found');
  const rawName = m[1];

  if (rawName === undefined) {
    if (request.method !== 'GET') return fail(405, 'method-not-allowed');
    return json({ files: await env.files.list() });
  }

  let name: string;
  try {
    name = decodeURIComponent(rawName);
  } catch {
    return fail(400, 'bad-name');
  }
  if (!NAME_RE.test(name)) return fail(400, 'bad-name');

  switch (request.method) {
    case 'GET': {
      const data = await env.files.get(name);
      if (!data) return fail(404, 'not-found');
      return binary(data, 'application/octet-stream');
    }
    case 'PUT': {
      const declared = Number(request.headers.get('Content-Length') ?? '0');
      if (declared > MAX_FILE_BYTES) return fail(413, 'too-large');
      const data = new Uint8Array(await request.arrayBuffer());
      if (data.length === 0) return fail(400, 'empty');
      if (data.length > MAX_FILE_BYTES) return fail(413, 'too-large');
      if (!(await env.files.get(name)) && (await env.files.count()) >= MAX_FILES) return fail(413, 'too-many-files');
      await env.files.put(name, data);
      return json({ ok: true });
    }
    case 'DELETE':
      await env.files.remove(name);
      return json({ ok: true });
    default:
      return fail(405, 'method-not-allowed');
  }
}

// ---------------------------------------------------------------- D1

interface D1Stmt {
  bind(...v: unknown[]): D1Stmt;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
}

export function d1Table(db: D1Like): FileTable {
  return {
    async list() {
      const r = await db.prepare('SELECT name, version FROM files ORDER BY name').all<FileRow>();
      return r.results;
    },
    async get(name) {
      const row = await db.prepare('SELECT data FROM files WHERE name = ?').bind(name).first<{ data: ArrayBuffer | number[] }>();
      return row ? new Uint8Array(row.data as ArrayBuffer) : null;
    },
    async put(name, data) {
      await keepCopy(db, name);
      await db
        .prepare(
          // La versione segue l'orologio: un file cancellato e ricreato non ripete mai una versione già vista.
          'INSERT INTO files (name, data, version) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data, version = max(files.version + 1, excluded.version)',
        )
        .bind(name, data, Date.now())
        .run();
    },
    async remove(name) {
      await db.prepare('DELETE FROM files WHERE name = ?').bind(name).run();
    },
    async count() {
      const r = await db.prepare('SELECT COUNT(*) AS n FROM files').first<{ n: number }>();
      return r?.n ?? 0;
    },
  };
}

const HISTORY_SQL = 'CREATE TABLE IF NOT EXISTS history (day TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (day, name))';
const RECEIPTS_SQL = 'CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, data BLOB NOT NULL)';
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * Prima di sovrascrivere un file si tiene da parte la versione precedente, una sola volta al giorno:
 * resta così lo stato com'era prima della prima modifica di quel giorno. Le tabelle si creano da sole.
 */
async function keepCopy(db: D1Like, name: string, now = Date.now()): Promise<void> {
  await db.prepare(HISTORY_SQL).run();
  await db.prepare('INSERT OR IGNORE INTO history (day, name, data) SELECT ?, name, data FROM files WHERE name = ?').bind(dayOf(now), name).run();
  await db.prepare('DELETE FROM history WHERE day < ?').bind(dayOf(now - HISTORY_DAYS * 86_400_000)).run();
}

const bytes = (row: { data: ArrayBuffer | number[] } | null): Uint8Array | null => (row ? new Uint8Array(row.data as ArrayBuffer) : null);

export function d1History(db: D1Like): HistoryTable {
  return {
    async list() {
      await db.prepare(HISTORY_SQL).run();
      return (await db.prepare('SELECT day, name FROM history ORDER BY day DESC, name').all<HistoryRow>()).results;
    },
    async get(day, name) {
      await db.prepare(HISTORY_SQL).run();
      return bytes(await db.prepare('SELECT data FROM history WHERE day = ? AND name = ?').bind(day, name).first<{ data: ArrayBuffer }>());
    },
  };
}

export function d1Receipts(db: D1Like): ReceiptTable {
  const ready = () => db.prepare(RECEIPTS_SQL).run();
  return {
    async get(id) {
      await ready();
      return bytes(await db.prepare('SELECT data FROM receipts WHERE id = ?').bind(id).first<{ data: ArrayBuffer }>());
    },
    async put(id, data) {
      await ready();
      await db.prepare('INSERT INTO receipts (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').bind(id, data).run();
    },
    async count() {
      await ready();
      return (await db.prepare('SELECT COUNT(*) AS n FROM receipts').first<{ n: number }>())?.n ?? 0;
    },
  };
}
