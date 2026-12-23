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

export interface ApiEnv {
  files: FileTable;
  accessKey: string | undefined;
  /** La richiesta porta una sessione valida (verificata da chi chiama). */
  session?: boolean;
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES = 200;
export const MIN_KEY_LENGTH = 32;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
const fail = (status: number, error: string): Response => json({ error }, status);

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
      return new Response(data as BodyInit, { headers: { ...HEADERS, 'Content-Type': 'application/octet-stream' } });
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
