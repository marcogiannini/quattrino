import { describe, expect, it } from 'vitest';
import { exportBackup, readBackup, transactionsToCsv } from '../src/core/backup';
import { utf8 } from '../src/core/crypto';
import { duplicateTransactions } from '../src/core/duplicates';
import { mergeSnapshots } from '../src/core/merge';
import { outgoingSnapshot, parseSnapshot } from '../src/core/snapshot';
import { sumByPerson } from '../src/core/stats';
import { SHARED_PERSON, type Snapshot } from '../src/core/types';
import { translator } from '../src/i18n';
import { fakeClock, newLedger } from './helpers';

const spesa = { type: 'expense' as const, amountCents: 1000, categoryId: 'cat-alimentari', date: '2026-10-30' };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('persone', () => {
  it('finché nessuno le usa i dati escono nel formato 4, senza la tabella', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    ledger.addTransaction(spesa);
    const out = clone(outgoingSnapshot(ledger.getSnapshot())) as { schema: number };
    expect(out.schema).toBe(4);
    expect('people' in out).toBe(false);
    expect(parseSnapshot(out).people).toEqual({});
    const file = JSON.parse(utf8.dec(await exportBackup(ledger.getSnapshot()))) as { snapshot: { schema: number } };
    expect(file.snapshot.schema).toBe(4);
  });

  it('dalla prima persona in poi il formato è il 5, e resta tale anche eliminandola', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const p = ledger.savePerson({ name: ' Marco ' });
    expect(p.name).toBe('Marco');
    const tx = ledger.addTransaction({ ...spesa, personId: p.id });
    const out = clone(outgoingSnapshot(ledger.getSnapshot()));
    expect(out.schema).toBe(5);
    expect(parseSnapshot(out).transactions[tx.id]!.personId).toBe(p.id);
    ledger.deletePerson(p.id);
    expect(outgoingSnapshot(ledger.getSnapshot()).schema).toBe(5);
    expect(ledger.unassigned()).toHaveLength(1);
    const back = await readBackup(await exportBackup(ledger.getSnapshot()));
    expect(back.people).toEqual({});
  });

  it('nomi vuoti, doppi o dati alterati sono rifiutati', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const p = ledger.savePerson({ name: 'Anna' });
    expect(() => ledger.savePerson({ name: 'anna' })).toThrow();
    expect(() => ledger.savePerson({ name: '  ' })).toThrow();
    expect(ledger.savePerson({ id: p.id, name: 'ANNA' }).color).toBe(p.color);
    const raw = clone(ledger.getSnapshot()) as unknown as { people: Record<string, { color: string }> };
    raw.people[p.id]!.color = 'red';
    expect(() => parseSnapshot(raw)).toThrow();
  });

  it('modificando un movimento la persona si cambia e si toglie', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const p = ledger.savePerson({ name: 'Anna' });
    const tx = ledger.addTransaction({ ...spesa, personId: p.id });
    expect(ledger.updateTransaction(tx.id, { note: 'x' }).personId).toBe(p.id);
    expect(ledger.updateTransaction(tx.id, { personId: SHARED_PERSON }).personId).toBe(SHARED_PERSON);
    expect('personId' in ledger.updateTransaction(tx.id, { personId: undefined })).toBe(false);
  });

  it('assegna in blocco solo i movimenti senza persona', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const a = ledger.savePerson({ name: 'Anna' });
    const b = ledger.savePerson({ name: 'Bruno' });
    ledger.addTransaction({ ...spesa, personId: b.id });
    ledger.addTransaction(spesa);
    ledger.addTransaction(spesa);
    expect(ledger.assignUnassigned(a.id)).toBe(2);
    expect(ledger.assignUnassigned(a.id)).toBe(0);
    expect(ledger.transactions().filter((x) => x.personId === b.id)).toHaveLength(1);
    expect(() => ledger.assignUnassigned('nessuno')).toThrow();
  });

  it('statistiche: chi non esiste più conta come "senza persona"', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const a = ledger.savePerson({ name: 'Anna' });
    const b = ledger.savePerson({ name: 'Bruno' });
    ledger.addTransaction({ ...spesa, amountCents: 3000, personId: a.id });
    ledger.addTransaction({ ...spesa, personId: b.id });
    ledger.deletePerson(b.id);
    const rows = sumByPerson(ledger.transactions(), ledger.personIds(), 'expense', '2026-10-01', '2026-10-31');
    expect(rows.map((r) => [r.personId, r.totalCents, r.share])).toEqual([[a.id, 3000, 0.75], [undefined, 1000, 0.25]]);
  });

  it('le ricorrenze portano la persona, e la tengono anche contro la copia di una versione vecchia', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    const p = ledger.savePerson({ name: 'Anna' });
    ledger.addRecurring({ type: 'expense', amountCents: 500, categoryId: 'cat-utenze', frequency: 'monthly', startDate: '2026-10-01', personId: p.id });
    ledger.generateRecurring('2026-10-02');
    const mine = ledger.getSnapshot();
    const id = ledger.transactions()[0]!.id;
    expect(mine.transactions[id]!.personId).toBe(p.id);
    const old = clone(mine) as Snapshot;
    delete old.transactions[id]!.personId;
    expect(mergeSnapshots(mine, old, '').snapshot.transactions[id]!.personId).toBe(p.id);
    expect(mergeSnapshots(old, mine, '').snapshot.transactions[id]!.personId).toBe(p.id);
  });

  it('due spese uguali di persone diverse non sono doppioni; il CSV ha la colonna solo se serve', async () => {
    const { ledger } = await newLedger(fakeClock().now);
    ledger.addTransaction(spesa);
    expect(transactionsToCsv(ledger.transactions(), ledger.categories()).split('\r\n')[0]).not.toContain('Persona');
    const a = ledger.savePerson({ name: 'Anna' });
    ledger.addTransaction({ ...spesa, personId: a.id });
    ledger.addTransaction({ ...spesa, personId: SHARED_PERSON });
    expect(duplicateTransactions(ledger.transactions(), ledger.categories())).toHaveLength(0);
    const csv = transactionsToCsv(ledger.transactions(), ledger.categories(), translator('it'), ledger.people());
    expect(csv.split('\r\n')[0]!.endsWith(';Persona')).toBe(true);
    expect(csv).toContain(';Famiglia');
    expect(csv).toContain(';Anna');
  });
});
