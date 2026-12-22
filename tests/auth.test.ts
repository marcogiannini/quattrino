import { beforeAll, describe, expect, it } from 'vitest';
import {
  COOKIE_NAME,
  MAX_FAILURES,
  PBKDF2_ITERATIONS,
  WINDOW_SECONDS,
  createSession,
  credentialsMatch,
  guard,
  makePasswordHash,
  parsePasswordHash,
  sessionValid,
  type AttemptStore,
  type AuthConfig,
} from '../server/auth';

const EMAIL = 'Marco@Example.com';
const PASSWORD = 'una-password-lunga-e-casuale';
const SECRET = 's'.repeat(48);
let cfg: AuthConfig;
let clock = 1_800_000_000;

function memoryAttempts(): AttemptStore {
  const rows: { ip: string; ts: number }[] = [];
  return {
    async failures(ip, since) { return rows.filter((r) => r.ip === ip && r.ts >= since).length; },
    async addFailure(ip, now) { rows.push({ ip, ts: now }); },
    async clear(ip) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ip === ip) rows.splice(i, 1); },
  };
}

beforeAll(async () => {
  cfg = { email: EMAIL, passwordHash: await makePasswordHash(PASSWORD), sessionSecret: SECRET, attempts: memoryAttempts(), now: () => clock };
});

const page = (path: string, init: RequestInit = {}) => new Request(`https://q.test${path}`, init);
const post = (email: string, password: string, ip = '1.1.1.1', extra: Record<string, string> = {}) =>
  page('/__auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': ip, ...extra },
    body: new URLSearchParams({ email, password }),
  });
const cookieOf = (res: Response): string => (res.headers.get('Set-Cookie') ?? '').split(';')[0];

describe('hash della password', () => {
  it('ha il formato atteso e non contiene la password', async () => {
    const h = await makePasswordHash(PASSWORD);
    expect(h.startsWith(`pbkdf2-sha256$${PBKDF2_ITERATIONS}$`)).toBe(true);
    expect(h).not.toContain(PASSWORD);
    expect(parsePasswordHash(h)).not.toBeNull();
  });
  it('rifiuta formati non validi', () => {
    for (const bad of ['', 'abc', 'pbkdf2-sha256$1$x$y', 'md5$100000$AAAA$BBBB', `pbkdf2-sha256$${PBKDF2_ITERATIONS + 1}$${'A'.repeat(24)}$${'A'.repeat(44)}`]) {
      expect(parsePasswordHash(bad)).toBeNull();
    }
  });
  it('accetta solo email e password giuste (email senza distinzione tra maiuscole)', async () => {
    expect(await credentialsMatch('marco@example.com', PASSWORD, cfg)).toBe(true);
    expect(await credentialsMatch(' MARCO@example.com ', PASSWORD, cfg)).toBe(true);
    expect(await credentialsMatch('marco@example.com', PASSWORD + 'x', cfg)).toBe(false);
    expect(await credentialsMatch('altro@example.com', PASSWORD, cfg)).toBe(false);
    expect(await credentialsMatch('', '', cfg)).toBe(false);
  });
});

describe('sessione', () => {
  it('valida, scade e non si falsifica', async () => {
    const t = await createSession(cfg, clock);
    expect(await sessionValid(t, cfg, clock)).toBe(true);
    expect(await sessionValid(t, cfg, clock + 31 * 86400)).toBe(false);
    const parts = t.split('.');
    parts[1] = String(Number(parts[1]) + 99999);
    expect(await sessionValid(parts.join('.'), cfg, clock)).toBe(false);
    expect(await sessionValid('v1.1.2.3', cfg, clock)).toBe(false);
    expect(await sessionValid('', cfg, clock)).toBe(false);
  });
  it('decade se cambia la password o il secret', async () => {
    const t = await createSession(cfg, clock);
    expect(await sessionValid(t, { ...cfg, passwordHash: await makePasswordHash('un-altra-password-lunga') }, clock)).toBe(false);
    expect(await sessionValid(t, { ...cfg, sessionSecret: 'z'.repeat(48) }, clock)).toBe(false);
  });
});

describe('guardia', () => {
  it('è spenta se non configurata e chiude il sito se la configurazione è a metà', async () => {
    expect(await guard(page('/'), { email: undefined, passwordHash: undefined, sessionSecret: undefined })).toBeNull();
    expect((await guard(page('/'), { ...cfg, sessionSecret: 'corto' }))?.status).toBe(503);
    expect((await guard(page('/api/files'), { ...cfg, passwordHash: 'x' }))?.status).toBe(503);
    expect((await guard(page('/'), { ...cfg, email: 'senza-chiocciola' }))?.status).toBe(503);
  });
  it('senza sessione: pagina di accesso per il browser, 401 per le API e il resto', async () => {
    const nav = await guard(page('/', { headers: { Accept: 'text/html,application/xhtml+xml' } }), cfg);
    expect(nav?.status).toBe(401);
    expect(await nav!.text()).toContain('name="password"');
    expect(nav!.headers.get('Cache-Control')).toBe('no-store');
    expect((await guard(page('/api/files'), cfg))?.status).toBe(401);
    expect((await guard(page('/assets/index.js'), cfg))?.status).toBe(401);
    expect((await guard(page('/sw.js'), cfg))?.status).toBe(401);
  });
  it('lascia passare solo i file pubblici del manifest', async () => {
    expect(await guard(page('/manifest.webmanifest'), cfg)).toBeNull();
    expect(await guard(page('/icon.svg'), cfg)).toBeNull();
    expect((await guard(page('/manifest.webmanifest/../api/files'), cfg))?.status ?? 401).toBe(401);
  });
  it('accesso corretto: cookie sicuro, poi la richiesta passa', async () => {
    const res = (await guard(post(EMAIL, PASSWORD), cfg))!;
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/');
    const set = res.headers.get('Set-Cookie')!;
    expect(set).toContain(`${COOKIE_NAME}=`);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(set).toContain(flag);
    expect(set).not.toContain('Domain=');
    const ok = await guard(page('/api/files', { headers: { Cookie: cookieOf(res) } }), cfg);
    expect(ok).toBeNull();
    const nav = await guard(page('/', { headers: { Cookie: cookieOf(res), Accept: 'text/html' } }), cfg);
    expect(nav).toBeNull();
  });
  it('un cookie scaduto o alterato non basta', async () => {
    const res = (await guard(post(EMAIL, PASSWORD, '2.2.2.2'), cfg))!;
    const c = cookieOf(res);
    const later = { ...cfg, now: () => clock + 40 * 86400 };
    expect((await guard(page('/api/files', { headers: { Cookie: c } }), later))?.status).toBe(401);
    expect((await guard(page('/api/files', { headers: { Cookie: c.slice(0, -3) + 'AAA' } }), cfg))?.status).toBe(401);
  });
  it('credenziali sbagliate: 401 senza cookie, senza rivelare quale campo è errato', async () => {
    const a = (await guard(post(EMAIL, 'sbagliata'), cfg))!;
    const b = (await guard(post('altro@example.com', PASSWORD, '3.3.3.3'), cfg))!;
    expect(a.status).toBe(401);
    expect(a.headers.get('Set-Cookie')).toBeNull();
    expect(await a.text()).toContain('Email o password non corrette.');
    expect(await b.text()).toContain('Email o password non corrette.');
  });
  it('blocca dopo troppi tentativi, solo per quell’indirizzo, e si sblocca col tempo', async () => {
    const attacker = '9.9.9.9';
    for (let i = 0; i < MAX_FAILURES; i++) expect((await guard(post(EMAIL, 'no' + i, attacker), cfg))?.status).toBe(401);
    const blocked = (await guard(post(EMAIL, PASSWORD, attacker), cfg))!;
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBe(String(WINDOW_SECONDS));
    expect(blocked.headers.get('Set-Cookie')).toBeNull();
    expect((await guard(post(EMAIL, PASSWORD, '8.8.8.8'), cfg))?.status).toBe(303);
    const later = { ...cfg, now: () => clock + WINDOW_SECONDS + 5 };
    expect((await guard(post(EMAIL, PASSWORD, attacker), later))?.status).toBe(303);
  });
  it('rifiuta POST da altre origini e corpi troppo grandi', async () => {
    expect((await guard(post(EMAIL, PASSWORD, '4.4.4.4', { Origin: 'https://evil.test' }), cfg))?.status).toBe(403);
    const big = page('/__auth/login', { method: 'POST', headers: { 'Content-Length': '99999', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'a=b' });
    expect((await guard(big, cfg))?.status).toBe(413);
  });
  it('accetta il modulo di un browser vero (Origin "null", Sec-Fetch-Site same-origin)', async () => {
    const res = await guard(post(EMAIL, PASSWORD, '6.6.6.6', { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' }), cfg);
    expect(res?.status).toBe(303);
    for (const site of ['cross-site', 'same-site']) {
      expect((await guard(post(EMAIL, PASSWORD, '6.6.6.6', { 'Sec-Fetch-Site': site }), cfg))?.status).toBe(403);
    }
    expect((await guard(post(EMAIL, PASSWORD, '6.6.6.6', { Origin: 'null' }), cfg))?.status).toBe(403);
    const page1 = await guard(page('/', { headers: { Accept: 'text/html' } }), cfg);
    expect(page1?.headers.get('Referrer-Policy')).toBe('same-origin');
  });
  it('uscita: cancella il cookie', async () => {
    const res = (await guard(page('/__auth/logout', { method: 'POST' }), cfg))!;
    expect(res.status).toBe(200);
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect((await guard(page('/__auth/logout'), cfg))?.status).toBe(405);
  });
  it('la pagina di accesso non riflette HTML nell’email', async () => {
    const res = (await guard(post('"><script>alert(1)</script>', 'x', '5.5.5.5'), cfg))!;
    const html = await res.text();
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
