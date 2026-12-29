import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { exportBackup, readBackup } from '../src/core/backup';
import { Ledger } from '../src/core/ledger';
import { movements } from '../src/core/movements';
import { mergeSnapshots } from '../src/core/merge';
import { accountBalance, goalStatus, upcoming } from '../src/core/planning';
import { parseSnapshot } from '../src/core/snapshot';
import { MemoryStorage } from '../src/storage/memory';
import { flushReceipts, loadReceipt, saveReceipt } from '../src/storage/receipts';
import { d1History, d1Receipts, d1Table, handleApi } from '../server/api';

const open = () => Ledger.open(new MemoryStorage(), { locale: 'it-IT' });

describe('conti, trasferimenti, obiettivi', () => {
  it('un trasferimento si modifica, si elimina e si ripristina senza cambiare id', async () => {
    const l = await open();
    const a = l.saveAccount({ name: 'Banca', openingCents: 0, since: '2026-12-01' });
    const b = l.saveAccount({ name: 'Contanti', openingCents: 0, since: '2026-12-01' });
    const tr = l.saveTransfer({ fromId: a.id, toId: b.id, amountCents: 100, date: '2026-12-03' });
    l.saveTransfer({ id: tr.id, fromId: b.id, toId: a.id, amountCents: 250, date: '2026-12-04', note: 'x' });
    expect(l.transfers()).toHaveLength(1);
    expect(l.transfers()[0]).toMatchObject({ id: tr.id, fromId: b.id, toId: a.id, amountCents: 250, date: '2026-12-04', note: 'x' });
    l.deleteTransfer(tr.id);
    expect(l.transfers()).toHaveLength(0);
    expect(() => l.saveTransfer({ id: tr.id, fromId: a.id, toId: b.id, amountCents: 1, date: '2026-12-04' })).toThrow();
    l.restoreTransfer(tr.id);
    // Un conto eliminato può restare dov'era, ma non essere scelto di nuovo altrove.
    l.deleteAccount(b.id);
    expect(l.saveTransfer({ id: tr.id, fromId: b.id, toId: a.id, amountCents: 300, date: '2026-12-04' }).amountCents).toBe(300);
    expect(() => l.saveTransfer({ fromId: b.id, toId: a.id, amountCents: 1, date: '2026-12-04' })).toThrow();
    expect(() => l.saveTransfer({ id: tr.id, fromId: a.id, toId: b.id, amountCents: 1, date: '2026-12-04' })).toThrow();
    parseSnapshot(JSON.parse(JSON.stringify(l.getSnapshot())));
  });

  it('i trasferimenti stanno tra i movimenti, in ordine di data e di inserimento', async () => {
    const l = await open();
    const a = l.saveAccount({ name: 'Banca', openingCents: 0, since: '2026-12-01' });
    const b = l.saveAccount({ name: 'Contanti', openingCents: 0, since: '2026-12-01' });
    const tx = (date: string) => l.addTransaction({ type: 'expense', amountCents: 200, categoryId: 'cat-casa', date }).id;
    const first = tx('2026-12-03');
    const tr = l.saveTransfer({ fromId: a.id, toId: b.id, amountCents: 100, date: '2026-12-03' }).id;
    const last = tx('2026-12-03');
    const later = tx('2026-12-05');
    expect(movements(l.transactions(), l.transfers()).map((x) => x.id)).toEqual([later, last, tr, first]);
  });

  it('il saldo parte dalla data indicata e i trasferimenti non sono spese', async () => {
    const l = await open();
    const cash = l.saveAccount({ name: 'Contanti', openingCents: 5000, since: '2026-12-01' });
    const bank = l.saveAccount({ name: 'Banca', openingCents: -1000, since: '2026-12-01' });
    l.addTransaction({ type: 'expense', amountCents: 200, categoryId: 'cat-casa', date: '2026-11-30', accountId: cash.id });
    l.addTransaction({ type: 'expense', amountCents: 700, categoryId: 'cat-casa', date: '2026-12-02', accountId: cash.id });
    l.saveTransfer({ fromId: bank.id, toId: cash.id, amountCents: 3000, date: '2026-12-03' });
    const bal = (a: typeof cash) => accountBalance(a, l.transactions(), l.transfers(), '2026-12-23');
    expect([bal(cash), bal(bank)]).toEqual([7300, -4000]);
    expect(l.transactions()).toHaveLength(2);
    expect(() => l.saveTransfer({ fromId: cash.id, toId: cash.id, amountCents: 1, date: '2026-12-03' })).toThrow();
    const t = l.transactions()[0]!;
    expect(l.updateTransaction(t.id, { note: 'x' }).accountId).toBe(cash.id);
    expect(l.updateTransaction(t.id, { accountId: undefined }).accountId).toBeUndefined();
  });

  it('obiettivi e scadenze', async () => {
    const l = await open();
    const g = l.saveGoal({ name: 'Ferie', targetCents: 90000, savedCents: 30000, dueDate: '2027-02-28' });
    expect(goalStatus(g, '2026-12-23').monthlyCents).toBe(20000);
    expect(goalStatus(g, '2027-03-01').overdue).toBe(true);
    l.addRecurring({ type: 'expense', amountCents: 52000, categoryId: 'cat-casa', frequency: 'monthly', startDate: '2026-12-05' });
    l.generateRecurring('2026-12-23');
    expect(upcoming(l.recurring(), l.getSnapshot().transactions, '2026-12-23').map((u) => u.date)).toEqual(['2027-01-05']);
  });

  it('viaggiano in sincronizzazione e backup; i dati dello schema 3 si leggono ancora', async () => {
    const a = await open();
    const b = await open();
    a.saveAccount({ name: 'Carta', openingCents: 0, since: '2026-01-01' });
    a.saveGoal({ name: 'Bici', targetCents: 100, savedCents: 0, dueDate: null });
    const copy = parseSnapshot(JSON.parse(JSON.stringify(a.getSnapshot())));
    b.applyRemote(copy);
    expect([b.accounts().length, b.goals().length]).toEqual([1, 1]);
    expect((await readBackup(await exportBackup(a.getSnapshot()))).accounts).toEqual(copy.accounts);
    const { accounts: _a, transfers: _t, goals: _g, ...old } = copy;
    const read = parseSnapshot({ ...old, schema: 3 });
    expect(read.accounts).toEqual({});
    expect(mergeSnapshots(b.getSnapshot(), read, '0').snapshot.accounts).toEqual(b.getSnapshot().accounts);
    expect(() => parseSnapshot({ ...old, schema: 4 })).toThrow();
  });
});

/** Finto D1 con le sole istruzioni usate da server/api.ts. */
function fakeD1() {
  const files = new Map<string, { data: Uint8Array; version: number }>();
  const history = new Map<string, { day: string; name: string; data: Uint8Array }>();
  const receipts = new Map<string, Uint8Array>();
  return {
    prepare(sql: string) {
      let v: unknown[] = [];
      const stmt = {
        bind(...x: unknown[]) { v = x; return stmt; },
        async run() {
          if (sql.startsWith('INSERT OR IGNORE INTO history')) {
            const [day, name] = v as string[];
            const f = files.get(name!);
            if (f && !history.has(`${day}/${name}`)) history.set(`${day}/${name}`, { day: day!, name: name!, data: f.data });
          } else if (sql.startsWith('INSERT INTO files')) files.set(v[0] as string, { data: v[1] as Uint8Array, version: v[2] as number });
          else if (sql.startsWith('DELETE FROM history')) for (const [k, h] of history) { if (h.day < (v[0] as string)) history.delete(k); }
          else if (sql.startsWith('INSERT INTO receipts')) receipts.set(v[0] as string, v[1] as Uint8Array);
        },
        async all<T>() { return { results: [...history.values()].map(({ day, name }) => ({ day, name })) as T[] }; },
        async first<T>() {
          if (sql.includes('FROM history WHERE')) return (history.get(`${v[0]}/${v[1]}`) ?? null) as T;
          if (sql.includes('FROM receipts WHERE')) return (receipts.has(v[0] as string) ? { data: receipts.get(v[0] as string) } : null) as T;
          if (sql.includes('COUNT(*) AS n FROM receipts')) return { n: receipts.size } as T;
          if (sql.includes('COUNT(*)')) return { n: files.size } as T;
          return (files.get(v[0] as string) ?? null) as T;
        },
      };
      return stmt;
    },
  };
}

describe('server: copie giornaliere e scontrini', () => {
  const db = fakeD1();
  const env = { files: d1Table(db), history: d1History(db), receipts: d1Receipts(db), accessKey: undefined, session: true };
  const call = (path: string, method = 'GET', body?: Uint8Array) =>
    handleApi(new Request(`https://x.test${path}`, { method, body: body as BodyInit | undefined, headers: { Origin: 'https://x.test' } }), env);

  it('tiene la versione precedente alla prima modifica del giorno', async () => {
    for (const n of [1, 2, 3]) await call('/api/files/snap-aaaaaaaa.quattrino', 'PUT', new Uint8Array([n]));
    const { copies } = (await (await call('/api/history')).json()) as { copies: { day: string; name: string }[] };
    expect(copies).toHaveLength(1);
    const res = await call(`/api/history/${copies[0]!.day}/${copies[0]!.name}`);
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1]);
    expect((await handleApi(new Request('https://x.test/api/history'), { ...env, session: false })).status).toBe(503);
  });

  it('accetta solo JPEG piccoli e li restituisce', async () => {
    expect((await call('/api/receipts/rc-12345678', 'PUT', new Uint8Array([1, 2]))).status).toBe(400);
    expect((await call('/api/receipts/rc-12345678', 'PUT', new Uint8Array(800 * 1024).fill(0xff))).status).toBe(413);
    expect((await call('/api/receipts/rc-12345678', 'PUT', new Uint8Array([0xff, 0xd8, 9]))).status).toBe(200);
    expect((await call('/api/receipts/rc-12345678')).headers.get('Content-Type')).toBe('image/jpeg');
  });

  it('una foto fatta senza rete parte più tardi', async () => {
    const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const sent: string[] = [];
    const up = (async (u: string) => { sent.push(u); return new Response('{}'); }) as unknown as typeof fetch;
    const id = await saveReceipt(new Uint8Array([0xff, 0xd8]), true, down);
    expect(await loadReceipt(id, true, down)).toHaveLength(2);
    await flushReceipts(up);
    await flushReceipts(up);
    expect(sent).toEqual([`/api/receipts/${id}`]);
    await expect(saveReceipt(new Uint8Array([0xff, 0xd8]), false, down)).rejects.toThrow();
  });
});
