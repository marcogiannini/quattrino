import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, handleApi, keyMatches, type ApiEnv, type FileTable } from '../server/api';
import { PassphraseCipher } from '../src/core/crypto';
import { Ledger } from '../src/core/ledger';
import { SyncEngine } from '../src/core/sync/engine';
import { ServerRemote } from '../src/core/sync/serverRemote';
import { SyncError } from '../src/core/sync/remote';
import { MemoryStorage } from '../src/storage/memory';

const KEY = 'k'.repeat(40);
function table(): FileTable {
  const m = new Map<string, { d: Uint8Array; v: number }>();
  return {
    async list() { return [...m].map(([name, x]) => ({ name, version: x.v })); },
    async get(n) { return m.get(n)?.d ?? null; },
    async put(n, d) { m.set(n, { d, v: (m.get(n)?.v ?? 0) + 1 }); },
    async remove(n) { m.delete(n); },
    async count() { return m.size; },
  };
}
const mk = (env: Partial<ApiEnv> = {}) => ({ files: table(), accessKey: KEY, ...env }) as ApiEnv;
const req = (path: string, init: RequestInit = {}, key: string | null = KEY) =>
  new Request(`https://x.test${path}`, { ...init, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(init.headers as object) } });

describe('API del server', () => {
  it('rifiuta senza chiave o con chiave sbagliata', async () => {
    const env = mk();
    expect((await handleApi(req('/api/files', {}, null), env)).status).toBe(401);
    expect((await handleApi(req('/api/files', {}, 'x'.repeat(40)), env)).status).toBe(401);
    expect((await handleApi(req('/api/files'), env)).status).toBe(200);
  });
  it('fail closed se la chiave non è configurata o è corta', async () => {
    expect((await handleApi(req('/api/files'), mk({ accessKey: undefined }))).status).toBe(503);
    expect((await handleApi(req('/api/files', {}, 'corta'), mk({ accessKey: 'corta' }))).status).toBe(503);
  });
  it('keyMatches', async () => {
    expect(await keyMatches('a', 'a')).toBe(true);
    expect(await keyMatches('a', 'b')).toBe(false);
  });
  it('scrive, legge, elenca ed elimina', async () => {
    const env = mk();
    const put = await handleApi(req('/api/files/snap-0a.quattrino', { method: 'PUT', body: new Uint8Array([1, 2, 3]) }), env);
    expect(put.status).toBe(200);
    const get = await handleApi(req('/api/files/snap-0a.quattrino'), env);
    expect([...new Uint8Array(await get.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(get.headers.get('Cache-Control')).toBe('no-store');
    const list = (await (await handleApi(req('/api/files'), env)).json()) as { files: { name: string }[] };
    expect(list.files.map((f) => f.name)).toEqual(['snap-0a.quattrino']);
    await handleApi(req('/api/files/snap-0a.quattrino', { method: 'DELETE' }), env);
    expect((await handleApi(req('/api/files/snap-0a.quattrino'), env)).status).toBe(404);
  });
  it('valida nomi, dimensioni e metodi', async () => {
    const env = mk();
    expect((await handleApi(req('/api/files/..%2Fx', { method: 'PUT', body: new Uint8Array([1]) }), env)).status).toBe(400);
    expect((await handleApi(req('/api/files/a b', { method: 'PUT', body: new Uint8Array([1]) }), env)).status).toBe(400);
    expect((await handleApi(req('/api/files/a', { method: 'PUT', body: new Uint8Array(MAX_FILE_BYTES + 1) }), env)).status).toBe(413);
    expect((await handleApi(req('/api/files/a', { method: 'PUT', body: new Uint8Array(0) }), env)).status).toBe(400);
    expect((await handleApi(req('/api/files', { method: 'POST' }), env)).status).toBe(405);
    expect((await handleApi(req('/api/altro'), env)).status).toBe(404);
  });
});

describe('ServerRemote + sincronizzazione', () => {
  const remoteFor = (env: ApiEnv, key = KEY) =>
    new ServerRemote({ accessKey: key, fetchImpl: ((url: string, init?: RequestInit) => handleApi(new Request(`https://x.test${url}`, init), env)) as typeof fetch });

  it('due dispositivi si scambiano i dati e il server vede solo byte cifrati', async () => {
    const env = mk();
    const a = await Ledger.open(new MemoryStorage(), { locale: 'it-IT' });
    const b = await Ledger.open(new MemoryStorage(), { locale: 'it-IT' });
    a.addTransaction({ type: 'expense', amountCents: 4200, date: '2026-02-01', categoryId: a.categories().find((c) => c.kind !== 'income')!.id, note: 'solo-mia' });
    const cipher = () => new PassphraseCipher('passphrase condivisa', 1000);
    await new SyncEngine(a, remoteFor(env), cipher()).sync();
    await new SyncEngine(b, remoteFor(env), cipher()).sync();
    expect(b.transactions().some((t) => t.note === 'solo-mia')).toBe(true);
    for (const f of await env.files.list()) {
      expect(new TextDecoder().decode((await env.files.get(f.name))!)).not.toContain('solo-mia');
    }
  });
  it('chiave errata → errore di tipo auth; server giù → offline', async () => {
    const env = mk();
    await expect(remoteFor(env, 'z'.repeat(40)).list()).rejects.toMatchObject({ kind: 'auth' });
    const down = new ServerRemote({ accessKey: KEY, fetchImpl: (() => Promise.reject(new TypeError('x'))) as typeof fetch });
    await expect(down.list()).rejects.toBeInstanceOf(SyncError);
    await expect(down.list()).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('API con la sessione del sito', () => {
  const same = { 'Sec-Fetch-Site': 'same-origin' };
  it('con sessione non serve la chiave, ma le modifiche devono venire dal sito', async () => {
    const env = mk({ accessKey: undefined, session: true });
    expect((await handleApi(req('/api/files', {}, null), env)).status).toBe(200);
    const put = (h: Record<string, string>) => handleApi(req('/api/files/a', { method: 'PUT', body: new Uint8Array([1]), headers: h }, null), env);
    expect((await put(same)).status).toBe(200);
    expect((await put({ 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await put({ Origin: 'https://evil.test' })).status).toBe(403);
  });
  it('senza sessione resta obbligatoria la chiave', async () => {
    expect((await handleApi(req('/api/files', {}, null), mk({ session: false }))).status).toBe(401);
    expect((await handleApi(req('/api/files', {}, null), mk({ accessKey: undefined, session: false }))).status).toBe(503);
  });
  it('il client senza chiave manda il cookie e nessuna intestazione Authorization', async () => {
    let seen: RequestInit | undefined;
    const remote = new ServerRemote({ accessKey: '', fetchImpl: (async (_u: unknown, init?: RequestInit) => { seen = init; return new Response('{"files":[]}'); }) as typeof fetch });
    await remote.list();
    expect(seen?.credentials).toBe('same-origin');
    expect((seen?.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
