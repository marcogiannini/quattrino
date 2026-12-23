import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CODE_MINUTES, COOKIE_NAME, DEVICE_COOKIE, MAX_CODE_TRIES, MAX_MAILS, PENDING_COOKIE,
  guard, hasSession, makePasswordHash, type AttemptStore, type AuthConfig, type AuthStore, type CodeRow,
} from '../server/auth';

const EMAIL = 'marco@example.com';
const PASSWORD = 'una-password-lunga-e-casuale';
let hash: string;
let clock: number;
let mails: string[];
let cfg: AuthConfig;

function attempts(): AttemptStore {
  const rows: { ip: string; ts: number }[] = [];
  return {
    async failures(ip, since) { return rows.filter((r) => r.ip === ip && r.ts >= since).length; },
    async addFailure(ip, now) { rows.push({ ip, ts: now }); },
    async clear(ip) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ip === ip) rows.splice(i, 1); },
  };
}
function store(): AuthStore {
  const codes = new Map<string, CodeRow>();
  let pw: { base: string; hash: string } | null = null;
  return {
    async getPassword() { return pw; },
    async setPassword(base, h) { pw = { base, hash: h }; },
    async saveCode(id, purpose, h, exp) { codes.set(id, { purpose, hash: h, exp, tries: 0 }); },
    async tryCode(id) { const r = codes.get(id); if (!r) return null; r.tries += 1; return { ...r }; },
    async deleteCode(id) { codes.delete(id); },
  };
}

beforeAll(async () => { hash = await makePasswordHash(PASSWORD); });
beforeEach(() => {
  clock = 1_800_000_000;
  mails = [];
  cfg = { email: EMAIL, passwordHash: hash, sessionSecret: 's'.repeat(48), attempts: attempts(), store: store(), now: () => clock, sendMail: async (_s, text) => { mails.push(text); } };
});

const post = (path: string, data: Record<string, string>, cookies = '') =>
  new Request(`https://q.test${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookies, 'CF-Connecting-IP': '1.1.1.1' }, body: new URLSearchParams(data) });
const cookieOf = (res: Response, name: string): string => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(';')[0] ?? '';
const lastCode = (digits: number): string => new RegExp(`\\b\\d{${digits}}\\b`).exec(mails.at(-1)!)![0];
const other = (code: string): string => (code.startsWith('0') ? '1' : '0') + code.slice(1);
const login = (cookies = '', password = PASSWORD) => guard(post('/__auth/login', { email: EMAIL, password }, cookies), cfg) as Promise<Response>;
const session = (cookie: string) => hasSession(new Request('https://q.test/', { headers: { Cookie: cookie } }), cfg);

describe('codice via email sui dispositivi nuovi', () => {
  it('password giusta non basta: serve il codice, poi il dispositivo è ricordato', async () => {
    const first = await login();
    expect(cookieOf(first, COOKIE_NAME)).toBe('');
    const pending = cookieOf(first, PENDING_COOKIE);
    expect(pending).not.toBe('');
    expect(mails).toHaveLength(1);
    const ok = (await guard(post('/__auth/code', { code: lastCode(6) }, pending), cfg))!;
    expect(ok.status).toBe(303);
    expect(await session(cookieOf(ok, COOKIE_NAME))).toBe(true);
    const again = await login(cookieOf(ok, DEVICE_COOKIE));
    expect(again.status).toBe(303);
    expect(mails).toHaveLength(1);
  });
  it('un codice si usa una volta, scade e dopo troppi tentativi si annulla', async () => {
    let pending = cookieOf(await login(), PENDING_COOKIE);
    let code = lastCode(6);
    await guard(post('/__auth/code', { code }, pending), cfg);
    expect((await guard(post('/__auth/code', { code }, pending), cfg))!.status).toBe(401);
    pending = cookieOf(await login(), PENDING_COOKIE);
    code = lastCode(6);
    clock += CODE_MINUTES * 60 + 1;
    expect((await guard(post('/__auth/code', { code }, pending), cfg))!.status).toBe(401);
    cfg.attempts = undefined; // si prova il solo limite legato al codice
    pending = cookieOf(await login(), PENDING_COOKIE);
    code = lastCode(6);
    for (let i = 0; i < MAX_CODE_TRIES; i++) await guard(post('/__auth/code', { code: other(code) }, pending), cfg);
    expect((await guard(post('/__auth/code', { code }, pending), cfg))!.status).toBe(401);
  });
  it('il cookie del dispositivo non vale come sessione, e senza password non fa entrare', async () => {
    const pending = cookieOf(await login(), PENDING_COOKIE);
    const ok = (await guard(post('/__auth/code', { code: lastCode(6) }, pending), cfg))!;
    const device = cookieOf(ok, DEVICE_COOKIE);
    expect(await session(device.replace(DEVICE_COOKIE, COOKIE_NAME))).toBe(false);
    expect((await login(device, 'sbagliata')).status).toBe(401);
  });
  it('se la posta non parte non si entra; oltre il limite non parte', async () => {
    cfg.sendMail = async () => { throw new Error('giù'); };
    const res = await login();
    expect(res.status).toBe(503);
    expect(cookieOf(res, COOKIE_NAME)).toBe('');
    cfg.sendMail = async (_s, text) => { mails.push(text); };
    for (let i = 0; i < MAX_MAILS; i++) await login();
    expect((await login()).status).toBe(429);
  });
  it('senza posta configurata si entra come prima e il recupero non esiste', async () => {
    cfg.sendMail = undefined;
    expect((await login()).status).toBe(303);
    expect((await guard(post('/__auth/reset', { email: EMAIL }), cfg))!.status).toBe(404);
  });
});

describe('recupero della password', () => {
  const NEW = 'nuova-password-molto-lunga';
  it('con il codice cambia password e annulla le sessioni vecchie', async () => {
    const p = cookieOf(await login(), PENDING_COOKIE);
    const old = cookieOf((await guard(post('/__auth/code', { code: lastCode(6) }, p), cfg))!, COOKIE_NAME);
    const start = (await guard(post('/__auth/reset', { email: EMAIL }), cfg))!;
    const pending = cookieOf(start, PENDING_COOKIE);
    const code = lastCode(8);
    expect((await guard(post('/__auth/reset/confirm', { code, password: 'corta' }, pending), cfg))!.status).toBe(400);
    expect((await guard(post('/__auth/reset/confirm', { code, password: NEW }, pending), cfg))!.status).toBe(200);
    expect(await session(old)).toBe(false);
    expect((await login()).status).toBe(401);
    expect((await login('', NEW)).status).toBe(200);
  });
  it('a un indirizzo diverso non manda nulla ma risponde allo stesso modo', async () => {
    const res = (await guard(post('/__auth/reset', { email: 'altro@example.com' }), cfg))!;
    expect(res.status).toBe(200);
    expect(cookieOf(res, PENDING_COOKIE)).not.toBe('');
    expect(mails).toHaveLength(0);
  });
  it('un codice di accesso non vale per cambiare password', async () => {
    const pending = cookieOf(await login(), PENDING_COOKIE);
    expect((await guard(post('/__auth/reset/confirm', { code: lastCode(6), password: NEW }, pending), cfg))!.status).toBe(401);
  });
  it('un nuovo LOGIN_HASH configurato prevale sulla password reimpostata', async () => {
    const pending = cookieOf((await guard(post('/__auth/reset', { email: EMAIL }), cfg))!, PENDING_COOKIE);
    await guard(post('/__auth/reset/confirm', { code: lastCode(8), password: NEW }, pending), cfg);
    cfg.passwordHash = await makePasswordHash('password-impostata-da-cloudflare');
    expect((await login('', NEW)).status).toBe(401);
    expect((await login('', 'password-impostata-da-cloudflare')).status).toBe(200);
  });
});
