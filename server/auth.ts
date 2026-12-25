/**
 * Accesso con email e password per il sito su Cloudflare Pages. Protegge TUTTO (pagina e API):
 * chi non ha una sessione valida vede solo la schermata di accesso.
 *
 *  - la password non è mai salvata in chiaro: si conserva un hash PBKDF2-SHA256 (vedi scripts/hash-password.mjs);
 *  - la sessione è un cookie HttpOnly/Secure/SameSite=Strict firmato con HMAC (nessuno stato sul server);
 *    cambiando la password o SESSION_SECRET tutte le sessioni esistenti decadono;
 *  - dopo 5 tentativi falliti da uno stesso indirizzo l'accesso si blocca per 15 minuti (contatore su D1);
 *  - con RESEND_API_KEY, un dispositivo nuovo deve anche inserire un codice ricevuto via email (poi è
 *    ricordato per 90 giorni) e la password si può reimpostare con un codice; senza, queste funzioni sono spente;
 *  - se nessuno dei tre valori è configurato la funzione è spenta; se ne manca solo una parte il sito si
 *    chiude (fail closed).
 */

import { codeMail, pageLang, translatePage, type PageLang } from './authText';

export const SESSION_DAYS = 30;
export const MAX_FAILURES = 5;
export const WINDOW_SECONDS = 15 * 60;
export const MIN_SECRET_LENGTH = 32;
export const COOKIE_NAME = '__Host-qtr_session';
const MAX_BODY = 4096;
export const DEVICE_DAYS = 90;
export const CODE_MINUTES = 10;
export const MAX_CODE_TRIES = 5;
export const MAX_MAILS = 5;
export const MIN_NEW_PASSWORD = 12;
export const DEVICE_COOKIE = '__Host-qtr_device';
export const PENDING_COOKIE = '__Host-qtr_pending';
/** Cloudflare Workers non accetta più di 100.000 iterazioni PBKDF2. */
export const PBKDF2_ITERATIONS = 100_000;

export interface AttemptStore {
  /** Numero di tentativi falliti di questo indirizzo da `since` (secondi Unix) in poi. */
  failures(ip: string, since: number): Promise<number>;
  addFailure(ip: string, now: number): Promise<void>;
  clear(ip: string): Promise<void>;
}

export type CodePurpose = 'login' | 'reset';

export interface CodeRow {
  purpose: CodePurpose;
  hash: string;
  exp: number;
  tries: number;
}

export interface AuthStore {
  /** Password reimpostata via email; `base` è il LOGIN_HASH in vigore in quel momento. */
  getPassword(): Promise<{ base: string; hash: string } | null>;
  setPassword(base: string, hash: string): Promise<void>;
  saveCode(id: string, purpose: CodePurpose, hash: string, exp: number): Promise<void>;
  /** Conta un tentativo (in modo atomico) e restituisce la riga aggiornata. */
  tryCode(id: string): Promise<CodeRow | null>;
  deleteCode(id: string): Promise<void>;
}

export interface AuthConfig {
  email: string | undefined;
  passwordHash: string | undefined;
  sessionSecret: string | undefined;
  attempts?: AttemptStore;
  store?: AuthStore;
  /** Presente solo se l'invio di email è configurato: spedisce all'indirizzo dell'account. */
  sendMail?: (subject: string, text: string) => Promise<void>;
  /** Lingua di pagine ed email, ricavata dalla richiesta. */
  lang?: PageLang;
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

const randomId = (bytes: number): string => urlSafe(b64e(crypto.getRandomValues(new Uint8Array(bytes))));

async function signToken(cfg: AuthConfig, kind: 'v1' | 'd1', exp: number): Promise<string> {
  const payload = `${kind}.${exp}.${randomId(12)}`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(cfg, 'sign'), enc.encode(payload)));
  return `${payload}.${urlSafe(b64e(sig))}`;
}

async function tokenValid(token: string, kind: 'v1' | 'd1', cfg: AuthConfig, nowSec: number): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== kind) return false;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp <= nowSec) return false;
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(cfg, 'verify'), b64d(fromUrlSafe(parts[3])) as BufferSource, enc.encode(parts.slice(0, 3).join('.')));
  } catch {
    return false;
  }
}

export const createSession = (cfg: AuthConfig, nowSec: number): Promise<string> => signToken(cfg, 'v1', nowSec + SESSION_DAYS * 86400);
export const sessionValid = (token: string, cfg: AuthConfig, nowSec: number): Promise<boolean> => tokenValid(token, 'v1', cfg, nowSec);

/** La configurazione con la password eventualmente reimpostata via email. Cambiare LOGIN_HASH la annulla. */
export async function effectiveConfig(cfg: AuthConfig): Promise<AuthConfig> {
  const saved = await cfg.store?.getPassword();
  return saved && saved.base === cfg.passwordHash && parsePasswordHash(saved.hash) ? { ...cfg, passwordHash: saved.hash } : cfg;
}

function readCookie(request: Request, name: string): string {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

const cookie = (name: string, value: string, maxAge: number): string =>
  `${name}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`;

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

const STYLE = `<style>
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
a{color:var(--text)}
button{font:inherit;font-weight:700;min-height:52px;border:0;border-radius:14px;background:var(--accent);color:var(--on-accent);cursor:pointer;margin-top:4px}
.err{color:var(--err);font-weight:600}
</style>`;

function htmlPage(status: number, body: string, extra: Record<string, string> = {}): Response {
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>Accedi · Quattrino</title>
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
${STYLE}
</head>
<body>
<main>
${body}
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

const heading = (text: string, message: string): string =>
  `<div><h1>Quattrino<span>.</span></h1><p>${text}</p></div>${message ? `<p class="err" role="alert">${escapeHtml(message)}</p>` : ''}`;

export function loginPage(status: number, message = '', email = '', extra: Record<string, string> = {}, canReset = false): Response {
  return htmlPage(
    status,
    `<form method="post" action="/__auth/login">
${heading('Accedi per aprire le tue spese.', message)}
<label>Email<input type="email" name="email" autocomplete="username" inputmode="email" required value="${escapeHtml(email)}" ${message ? '' : 'autofocus'}></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required ${message ? 'autofocus' : ''}></label>
<button type="submit">Accedi</button>
${canReset ? '<p><a href="/__auth/reset">Password dimenticata?</a></p>' : ''}
</form>`,
    extra,
  );
}

const codeField = (digits: number): string =>
  `<label>Codice di ${digits} cifre<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{${digits}}" maxlength="${digits}" required autofocus></label>`;

function codePage(status: number, message = '', extra: Record<string, string> = {}): Response {
  return htmlPage(
    status,
    `<form method="post" action="/__auth/code">
${heading('Dispositivo nuovo: ti ho inviato un codice via email. Vale 10 minuti.', message)}
${codeField(6)}
<button type="submit">Conferma</button>
<p><a href="/__auth/login">Ricomincia</a></p>
</form>`,
    extra,
  );
}

function resetPage(status: number, message = ''): Response {
  return htmlPage(
    status,
    `<form method="post" action="/__auth/reset">
${heading('Scrivi l’email dell’account: riceverai un codice per scegliere una nuova password.', message)}
<label>Email<input type="email" name="email" autocomplete="username" required autofocus></label>
<button type="submit">Inviami il codice</button>
<p><a href="/__auth/login">Torna all’accesso</a></p>
</form>`,
  );
}

function newPasswordPage(status: number, message = '', extra: Record<string, string> = {}): Response {
  return htmlPage(
    status,
    `<form method="post" action="/__auth/reset/confirm">
${heading('Se l’indirizzo è quello dell’account, ti è arrivato un codice.', message)}
${codeField(8)}
<label>Nuova password (almeno ${MIN_NEW_PASSWORD} caratteri)<input type="password" name="password" autocomplete="new-password" minlength="${MIN_NEW_PASSWORD}" required></label>
<button type="submit">Salva la nuova password</button>
<p><a href="/__auth/login">Torna all’accesso</a></p>
</form>`,
    extra,
  );
}

// ---------------------------------------------------------------- guardia

/** File pubblici necessari al browser prima dell'accesso (il manifest viene richiesto senza cookie). */
const PUBLIC_PATHS = new Set(['/manifest.webmanifest', '/icon.svg', '/favicon.ico', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png']);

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

const clock = (cfg: AuthConfig): number => (cfg.now ?? (() => Math.floor(Date.now() / 1000)))();
const mailEnabled = (cfg: AuthConfig): boolean => Boolean(cfg.sendMail && cfg.store);

/** Vero solo se l'accesso è configurato del tutto e la richiesta porta una sessione valida. */
export async function hasSession(request: Request, cfg: AuthConfig): Promise<boolean> {
  if (!authConfigured(cfg)) return false;
  const token = readCookie(request, COOKIE_NAME);
  return Boolean(token) && (await sessionValid(token, await effectiveConfig(cfg), clock(cfg)));
}

/** Pagine e risposte di accesso, nella lingua del browser. */
export async function guard(request: Request, env: AuthConfig): Promise<Response | null> {
  const lang = pageLang(request.headers.get('Accept-Language'));
  const res = await protect(request, { ...env, lang });
  if (!res || lang === 'it' || !(res.headers.get('Content-Type') ?? '').startsWith('text/html')) return res;
  return new Response(translatePage(await res.text(), lang), { status: res.status, headers: res.headers });
}

/** Restituisce una risposta se la richiesta va bloccata o gestita qui, altrimenti null (si può proseguire). */
async function protect(request: Request, env: AuthConfig): Promise<Response | null> {
  if (!authEnabled(env)) return null;
  if (!authConfigured(env)) return json({ error: 'login-not-configured' }, 503);

  const url = new URL(request.url);
  const path = url.pathname;
  if (PUBLIC_PATHS.has(path)) return null;
  if (path === '/__auth/status') return json({ enabled: true, codes: mailEnabled(env) }, 200);

  if (path === '/__auth/logout') {
    if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
    if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
    const res = json({ ok: true }, 200);
    res.headers.append('Set-Cookie', cookie(COOKIE_NAME, '', 0));
    res.headers.append('Set-Cookie', cookie(DEVICE_COOKIE, '', 0));
    return res;
  }

  const cfg = await effectiveConfig(env);
  const now = clock(cfg);
  const isGet = request.method === 'GET' || request.method === 'HEAD';

  const forms: Record<string, (r: Request, c: AuthConfig, n: number) => Promise<Response>> = {
    '/__auth/login': login,
    '/__auth/code': confirmCode,
    '/__auth/reset': startReset,
    '/__auth/reset/confirm': confirmReset,
  };
  const handler = forms[path];
  if (handler) {
    if (path !== '/__auth/login' && !mailEnabled(cfg)) return json({ error: 'not-found' }, 404);
    if (isGet) return path === '/__auth/reset' ? resetPage(200) : loginPage(200, '', '', {}, mailEnabled(cfg));
    if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
    if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
    if (Number(request.headers.get('Content-Length') ?? '0') > MAX_BODY) return json({ error: 'too-large' }, 413);
    return handler(request, cfg, now);
  }

  const token = readCookie(request, COOKIE_NAME);
  if (token && (await sessionValid(token, cfg, now))) return null;

  if (path.startsWith('/api/')) return json({ error: 'login-required' }, 401);
  const wantsPage = request.method === 'GET' && (request.headers.get('Accept') ?? '').includes('text/html');
  if (wantsPage) return loginPage(401, '', '', {}, mailEnabled(cfg));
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

const clientIp = (request: Request): string => request.headers.get('CF-Connecting-IP') ?? 'unknown';

async function blocked(cfg: AuthConfig, key: string, now: number, max: number): Promise<boolean> {
  return Boolean(cfg.attempts) && (await cfg.attempts!.failures(key, now - WINDOW_SECONDS)) >= max;
}

async function fields(request: Request, ...names: string[]): Promise<string[] | null> {
  try {
    const form = await request.formData();
    return names.map((n) => {
      const v = form.get(n);
      return typeof v === 'string' ? v.slice(0, 1024) : '';
    });
  } catch {
    return null;
  }
}

/** Il codice non è salvato in chiaro: se ne conserva l'HMAC, legato all'identificativo della richiesta. */
async function codeHash(cfg: AuthConfig, id: string, code: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(cfg, 'sign'), enc.encode(`code|${id}|${code}`));
  return b64e(new Uint8Array(sig));
}

function randomDigits(n: number): string {
  let out = '';
  while (out.length < n) {
    const [b] = crypto.getRandomValues(new Uint8Array(1));
    if (b < 250) out += String(b % 10); // senza distorsione
  }
  return out;
}

/** Crea e spedisce un codice. Restituisce l'identificativo da mettere nel cookie, null se il limite è raggiunto. */
async function sendCode(cfg: AuthConfig, purpose: CodePurpose, digits: number, now: number): Promise<string | null> {
  const key = `mail:${purpose}`;
  if (await blocked(cfg, key, now, MAX_MAILS)) return null;
  await cfg.attempts?.addFailure(key, now);
  const id = randomId(24);
  const code = randomDigits(digits);
  await cfg.store!.saveCode(id, purpose, await codeHash(cfg, id, code), now + CODE_MINUTES * 60);
  const mail = codeMail(cfg.lang ?? 'it', purpose, code, CODE_MINUTES);
  await cfg.sendMail!(mail.subject, mail.text);
  return id;
}

async function codeMatches(cfg: AuthConfig, id: string, code: string, purpose: CodePurpose, now: number): Promise<'ok' | 'wrong' | 'gone'> {
  const row = id ? await cfg.store!.tryCode(id) : null;
  if (!row || row.purpose !== purpose || row.exp <= now || row.tries > MAX_CODE_TRIES) return 'gone';
  return (await sameText(row.hash, await codeHash(cfg, id, code.trim()))) ? 'ok' : 'wrong';
}

async function enter(cfg: AuthConfig, now: number, trustDevice: boolean): Promise<Response> {
  const headers = new Headers({ ...BASE_HEADERS, Location: '/' });
  headers.append('Set-Cookie', cookie(COOKIE_NAME, await createSession(cfg, now), SESSION_DAYS * 86400));
  if (trustDevice) {
    headers.append('Set-Cookie', cookie(DEVICE_COOKIE, await signToken(cfg, 'd1', now + DEVICE_DAYS * 86400), DEVICE_DAYS * 86400));
    headers.append('Set-Cookie', cookie(PENDING_COOKIE, '', 0));
  }
  return new Response(null, { status: 303, headers });
}

const tooMany = (): Response => loginPage(429, 'Troppi tentativi. Riprova tra 15 minuti.', '', { 'Retry-After': String(WINDOW_SECONDS) });
const noMail = (): Response => loginPage(503, 'Non riesco a inviare il codice via email. Riprova più tardi.');

async function login(request: Request, cfg: AuthConfig, now: number): Promise<Response> {
  const ip = clientIp(request);
  const canReset = mailEnabled(cfg);
  if (await blocked(cfg, ip, now, MAX_FAILURES)) return tooMany();
  const f = await fields(request, 'email', 'password');
  if (!f) return loginPage(400, 'Richiesta non valida.', '', {}, canReset);
  const [email, password] = [f[0].slice(0, 254), f[1]];

  if (!(await credentialsMatch(email, password, cfg))) {
    await cfg.attempts?.addFailure(ip, now);
    return loginPage(401, 'Email o password non corrette.', email, {}, canReset);
  }
  await cfg.attempts?.clear(ip);

  if (!mailEnabled(cfg) || (await tokenValid(readCookie(request, DEVICE_COOKIE), 'd1', cfg, now))) return enter(cfg, now, false);
  try {
    const id = await sendCode(cfg, 'login', 6, now);
    if (!id) return tooMany();
    return codePage(200, '', { 'Set-Cookie': cookie(PENDING_COOKIE, id, CODE_MINUTES * 60) });
  } catch {
    return noMail();
  }
}

async function confirmCode(request: Request, cfg: AuthConfig, now: number): Promise<Response> {
  const ip = clientIp(request);
  if (await blocked(cfg, ip, now, MAX_FAILURES)) return tooMany();
  const id = readCookie(request, PENDING_COOKIE);
  const f = await fields(request, 'code');
  const outcome = f ? await codeMatches(cfg, id, f[0], 'login', now) : 'wrong';
  if (outcome === 'gone') return loginPage(401, 'Codice scaduto: accedi di nuovo.', '', {}, true);
  if (outcome === 'wrong') {
    await cfg.attempts?.addFailure(ip, now);
    return codePage(401, 'Codice non corretto.');
  }
  await cfg.store!.deleteCode(id);
  return enter(cfg, now, true);
}

async function startReset(request: Request, cfg: AuthConfig, now: number): Promise<Response> {
  const f = await fields(request, 'email');
  if (!f) return resetPage(400, 'Richiesta non valida.');
  // La risposta è la stessa per qualsiasi indirizzo: non rivela quale sia quello dell'account.
  let id: string | null = randomId(24);
  if (await sameText(f[0].trim().toLowerCase(), (cfg.email ?? '').trim().toLowerCase())) {
    try {
      id = await sendCode(cfg, 'reset', 8, now);
    } catch {
      return noMail();
    }
    if (!id) return tooMany();
  }
  return newPasswordPage(200, '', { 'Set-Cookie': cookie(PENDING_COOKIE, id, CODE_MINUTES * 60) });
}

async function confirmReset(request: Request, cfg: AuthConfig, now: number): Promise<Response> {
  const ip = clientIp(request);
  if (await blocked(cfg, ip, now, MAX_FAILURES)) return tooMany();
  const id = readCookie(request, PENDING_COOKIE);
  const f = await fields(request, 'code', 'password');
  if (!f) return newPasswordPage(400, 'Richiesta non valida.');
  if (f[1].length < MIN_NEW_PASSWORD) return newPasswordPage(400, `La password deve avere almeno ${MIN_NEW_PASSWORD} caratteri.`);
  const outcome = await codeMatches(cfg, id, f[0], 'reset', now);
  if (outcome === 'gone') return resetPage(401, 'Codice scaduto: richiedine un altro.');
  if (outcome === 'wrong') {
    await cfg.attempts?.addFailure(ip, now);
    return newPasswordPage(401, 'Codice non corretto.');
  }
  await cfg.store!.deleteCode(id);
  // `cfg.passwordHash` può essere già una password reimpostata: la base resta il LOGIN_HASH configurato.
  const saved = await cfg.store!.getPassword();
  const base = saved && saved.hash === cfg.passwordHash ? saved.base : cfg.passwordHash!;
  await cfg.store!.setPassword(base, await makePasswordHash(f[1]));
  return loginPage(200, 'Password cambiata: accedi con quella nuova.', '', { 'Set-Cookie': cookie(PENDING_COOKIE, '', 0) }, true);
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

export function d1AuthStore(db: D1Like): AuthStore {
  let ready: Promise<unknown> | undefined;
  const init = (): Promise<unknown> =>
    (ready ??= Promise.all([
      db.prepare('CREATE TABLE IF NOT EXISTS login_codes (id TEXT PRIMARY KEY, purpose TEXT NOT NULL, hash TEXT NOT NULL, exp INTEGER NOT NULL, tries INTEGER NOT NULL)').run(),
      db.prepare('CREATE TABLE IF NOT EXISTS login_password (k INTEGER PRIMARY KEY, base TEXT NOT NULL, hash TEXT NOT NULL)').run(),
    ]).catch((e) => {
      ready = undefined;
      throw e;
    }));
  return {
    async getPassword() {
      await init();
      return db.prepare('SELECT base, hash FROM login_password WHERE k = 1').bind().first<{ base: string; hash: string }>();
    },
    async setPassword(base, hash) {
      await init();
      await db.prepare('INSERT INTO login_password (k, base, hash) VALUES (1, ?, ?) ON CONFLICT(k) DO UPDATE SET base = excluded.base, hash = excluded.hash').bind(base, hash).run();
    },
    async saveCode(id, purpose, hash, exp) {
      await init();
      await db.prepare('DELETE FROM login_codes WHERE exp < ?').bind(exp - CODE_MINUTES * 60).run();
      await db.prepare('INSERT INTO login_codes (id, purpose, hash, exp, tries) VALUES (?, ?, ?, ?, 0)').bind(id, purpose, hash, exp).run();
    },
    async tryCode(id) {
      await init();
      return db.prepare('UPDATE login_codes SET tries = tries + 1 WHERE id = ? RETURNING purpose, hash, exp, tries').bind(id).first<CodeRow>();
    },
    async deleteCode(id) {
      await init();
      await db.prepare('DELETE FROM login_codes WHERE id = ?').bind(id).run();
    },
  };
}

/** Invio con Resend. Senza un dominio verificato si può scrivere solo all'indirizzo del proprio account. */
export function resendMailer(apiKey: string, to: string, from = 'Quattrino <onboarding@resend.dev>', fetchImpl: typeof fetch = (...a) => fetch(...a)) {
  return async (subject: string, text: string): Promise<void> => {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!res.ok) throw new Error(`Invio email non riuscito (${res.status}).`);
  };
}
