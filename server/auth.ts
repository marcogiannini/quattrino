/**
 * Accesso con email e password per il sito su Cloudflare Pages. Protegge TUTTO (pagina e API):
 * chi non ha una sessione valida vede solo la schermata di accesso.
 *
 *  - la password non è mai salvata in chiaro: si conserva un hash PBKDF2-SHA256 (vedi scripts/hash-password.mjs);
 *  - la sessione è un cookie HttpOnly/Secure/SameSite=Strict firmato con HMAC (nessuno stato sul server);
 *    cambiando la password o SESSION_SECRET tutte le sessioni esistenti decadono;
 *  - dopo 5 tentativi falliti da uno stesso indirizzo l'accesso si blocca per 15 minuti (contatore su D1);
 *  - se nessuno dei tre valori è configurato la funzione è spenta; se ne manca solo una parte il sito si
 *    chiude (fail closed).
 */

export const SESSION_DAYS = 30;
export const MAX_FAILURES = 5;
export const WINDOW_SECONDS = 15 * 60;
export const MIN_SECRET_LENGTH = 32;
export const COOKIE_NAME = '__Host-qtr_session';
const MAX_BODY = 4096;
/** Cloudflare Workers non accetta più di 100.000 iterazioni PBKDF2. */
export const PBKDF2_ITERATIONS = 100_000;

export interface AttemptStore {
  /** Numero di tentativi falliti di questo indirizzo da `since` (secondi Unix) in poi. */
  failures(ip: string, since: number): Promise<number>;
  addFailure(ip: string, now: number): Promise<void>;
  clear(ip: string): Promise<void>;
}

export interface AuthConfig {
  email: string | undefined;
  passwordHash: string | undefined;
  sessionSecret: string | undefined;
  attempts?: AttemptStore;
  /** Secondi Unix; sostituibile nei test. */
  now?: () => number;
}

const enc = new TextEncoder();

// ---------------------------------------------------------------- utilità

function b64e(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64d(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const urlSafe = (s: string): string => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrlSafe = (s: string): string => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return t + '='.repeat((4 - (t.length % 4)) % 4);
};

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Confronto a tempo costante tra due stringhe (si confrontano i loro hash). */
async function sameText(a: string, b: string): Promise<boolean> {
  return equalBytes(await sha256(a), await sha256(b));
}

// ---------------------------------------------------------------- password

export interface ParsedHash {
  iterations: number;
  salt: Uint8Array;
  hash: Uint8Array;
}

/** Formato: pbkdf2-sha256$<iterazioni>$<sale base64>$<hash base64> */
export function parsePasswordHash(value: string): ParsedHash | null {
  const parts = value.trim().split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return null;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > PBKDF2_ITERATIONS) return null;
  try {
    const salt = b64d(parts[2]);
    const hash = b64d(parts[3]);
    if (salt.length < 16 || hash.length !== 32) return null;
    return { iterations, salt, hash };
  } catch {
    return null;
  }
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function makePasswordHash(password: string, salt?: Uint8Array): Promise<string> {
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const h = await derive(password, s, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64e(s)}$${b64e(h)}`;
}

/** Controlla email e password. Fa sempre lo stesso lavoro, anche se l'email è sbagliata. */
export async function credentialsMatch(email: string, password: string, cfg: AuthConfig): Promise<boolean> {
  const parsed = parsePasswordHash(cfg.passwordHash ?? '');
  if (!parsed) return false;
  const derived = await derive(password, parsed.salt, parsed.iterations);
  const passOk = equalBytes(derived, parsed.hash);
  const mailOk = await sameText(email.trim().toLowerCase(), (cfg.email ?? '').trim().toLowerCase());
  return passOk && mailOk;
}

// ---------------------------------------------------------------- sessione

async function hmacKey(cfg: AuthConfig, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  // Il sale della password entra nella chiave: cambiando la password le sessioni vecchie non valgono più.
  return crypto.subtle.importKey('raw', enc.encode(`${cfg.sessionSecret}|${cfg.passwordHash}`), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function createSession(cfg: AuthConfig, nowSec: number): Promise<string> {
  const exp = nowSec + SESSION_DAYS * 86400;
  const nonce = urlSafe(b64e(crypto.getRandomValues(new Uint8Array(12))));
  const payload = `v1.${exp}.${nonce}`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(cfg, 'sign'), enc.encode(payload)));
  return `${payload}.${urlSafe(b64e(sig))}`;
}

export async function sessionValid(token: string, cfg: AuthConfig, nowSec: number): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp <= nowSec) return false;
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(cfg, 'verify'), b64d(fromUrlSafe(parts[3])) as BufferSource, enc.encode(parts.slice(0, 3).join('.')));
  } catch {
    return false;
  }
}

function readCookie(request: Request, name: string): string {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

const sessionCookie = (value: string, maxAge: number): string =>
  `${COOKIE_NAME}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`;

// ---------------------------------------------------------------- risposte

const BASE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const json = (body: unknown, status: number, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extra } });

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function loginPage(status: number, message = '', email = '', extra: Record<string, string> = {}): Response {
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>Accedi · Quattrino</title>
<style>
:root{color-scheme:dark light;--bg:#000;--surface:#0f0f0f;--text:#fff;--muted:#b3b3b3;--line:#3a3a3a;--accent:#ff6a00;--on-accent:#000;--err:#ff8a80}
@media (prefers-color-scheme:light){:root{--bg:#fff;--surface:#f5f5f5;--text:#000;--muted:#595959;--line:#8a8a8a;--accent:#ff6a00;--err:#b00020}}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{min-height:100dvh;display:grid;place-items:center;padding:24px}
form{width:100%;max-width:380px;display:grid;gap:14px}
h1{margin:0 0 4px;font-size:28px;letter-spacing:-.01em}
h1 span{color:var(--accent)}
p{margin:0;color:var(--muted)}
label{display:grid;gap:6px;font-weight:600;font-size:15px}
input{font:inherit;color:var(--text);background:var(--surface);border:2px solid var(--line);border-radius:12px;padding:13px 14px;min-height:48px}
input:focus-visible,button:focus-visible{outline:3px solid var(--text);outline-offset:2px}
button{font:inherit;font-weight:700;min-height:52px;border:0;border-radius:14px;background:var(--accent);color:var(--on-accent);cursor:pointer;margin-top:4px}
.err{color:var(--err);font-weight:600}
</style>
</head>
<body>
<main>
<form method="post" action="/__auth/login">
<div><h1>Quattrino<span>.</span></h1><p>Accedi per aprire le tue spese.</p></div>
${message ? `<p class="err" role="alert">${escapeHtml(message)}</p>` : ''}
<label>Email<input type="email" name="email" autocomplete="username" inputmode="email" required value="${escapeHtml(email)}" ${message ? '' : 'autofocus'}></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required ${message ? 'autofocus' : ''}></label>
<button type="submit">Accedi</button>
</form>
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      ...BASE_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      // Con no-referrer il browser invierebbe il modulo con Origin "null".
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      ...extra,
    },
  });
}

// ---------------------------------------------------------------- guardia

/** File pubblici necessari al browser prima dell'accesso (il manifest viene richiesto senza cookie). */
const PUBLIC_PATHS = new Set(['/manifest.webmanifest', '/icon.svg', '/favicon.ico']);

export function authEnabled(cfg: AuthConfig): boolean {
  return Boolean(cfg.email || cfg.passwordHash || cfg.sessionSecret);
}

export function authConfigured(cfg: AuthConfig): boolean {
  return Boolean(
    cfg.email &&
      cfg.email.includes('@') &&
      parsePasswordHash(cfg.passwordHash ?? '') &&
      cfg.sessionSecret &&
      cfg.sessionSecret.length >= MIN_SECRET_LENGTH,
  );
}

/** Vero solo se l'accesso è configurato del tutto e la richiesta porta una sessione valida. */
export async function hasSession(request: Request, cfg: AuthConfig): Promise<boolean> {
  if (!authConfigured(cfg)) return false;
  const now = (cfg.now ?? (() => Math.floor(Date.now() / 1000)))();
  const token = readCookie(request, COOKIE_NAME);
  return Boolean(token) && (await sessionValid(token, cfg, now));
}

/** Restituisce una risposta se la richiesta va bloccata o gestita qui, altrimenti null (si può proseguire). */
export async function guard(request: Request, cfg: AuthConfig): Promise<Response | null> {
  if (!authEnabled(cfg)) return null;
  if (!authConfigured(cfg)) return json({ error: 'login-not-configured' }, 503);

  const now = (cfg.now ?? (() => Math.floor(Date.now() / 1000)))();
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/__auth/status') return json({ enabled: true }, 200);

  if (path === '/__auth/logout') {
    if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
    if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }

  if (path === '/__auth/login') {
    if (request.method === 'GET' || request.method === 'HEAD') return loginPage(200);
    if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
    return login(request, cfg, now);
  }

  if (PUBLIC_PATHS.has(path)) return null;

  const token = readCookie(request, COOKIE_NAME);
  if (token && (await sessionValid(token, cfg, now))) return null;

  if (path.startsWith('/api/')) return json({ error: 'login-required' }, 401);
  const wantsPage = request.method === 'GET' && (request.headers.get('Accept') ?? '').includes('text/html');
  if (wantsPage) return loginPage(401);
  return json({ error: 'login-required' }, 401);
}

/**
 * La richiesta viene dal nostro sito? Si usa Sec-Fetch-Site (lo imposta il browser, una pagina non
 * può falsificarlo); solo se manca si confronta Origin, che i browser mandano come "null" quando la
 * pagina ha Referrer-Policy: no-referrer.
 */
export function sameOrigin(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}

async function login(request: Request, cfg: AuthConfig, now: number): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('Content-Length') ?? '0') > MAX_BODY) return json({ error: 'too-large' }, 413);

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const store = cfg.attempts;
  if (store && (await store.failures(ip, now - WINDOW_SECONDS)) >= MAX_FAILURES) {
    return loginPage(429, 'Troppi tentativi. Riprova tra 15 minuti.', '', { 'Retry-After': String(WINDOW_SECONDS) });
  }

  let email = '';
  let password = '';
  try {
    const form = await request.formData();
    const e = form.get('email');
    const p = form.get('password');
    email = typeof e === 'string' ? e.slice(0, 254) : '';
    password = typeof p === 'string' ? p.slice(0, 1024) : '';
  } catch {
    return loginPage(400, 'Richiesta non valida.');
  }

  if (!(await credentialsMatch(email, password, cfg))) {
    if (store) await store.addFailure(ip, now);
    return loginPage(401, 'Email o password non corrette.', email);
  }

  if (store) await store.clear(ip);
  const token = await createSession(cfg, now);
  return new Response(null, {
    status: 303,
    headers: { ...BASE_HEADERS, Location: '/', 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) },
  });
}

// ---------------------------------------------------------------- tentativi su D1

interface D1Stmt {
  bind(...v: unknown[]): D1Stmt;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}
interface D1Like {
  prepare(sql: string): D1Stmt;
}

export function d1Attempts(db: D1Like): AttemptStore {
  let ready: Promise<unknown> | undefined;
  const init = (): Promise<unknown> =>
    (ready ??= db
      .prepare('CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, ts INTEGER NOT NULL)')
      .run()
      .catch((e) => {
        ready = undefined;
        throw e;
      }));
  return {
    async failures(ip, since) {
      await init();
      const r = await db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND ts >= ?').bind(ip, since).first<{ n: number }>();
      return r?.n ?? 0;
    },
    async addFailure(ip, now) {
      await init();
      await db.prepare('INSERT INTO login_attempts (ip, ts) VALUES (?, ?)').bind(ip, now).run();
      await db.prepare('DELETE FROM login_attempts WHERE ts < ?').bind(now - WINDOW_SECONDS * 4).run();
    },
    async clear(ip) {
      await init();
      await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
    },
  };
}
