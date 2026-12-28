import { describe, expect, it } from 'vitest';
import { detectColumns, parseCsv, planFiles, type ImportFile } from '../src/core/csvImport';
import { duplicateTransactions } from '../src/core/duplicates';
import type { Ledger } from '../src/core/ledger';
import { fakeClock, newLedger } from './helpers';

const file = (body: string, account?: string, header = 'Data;Importo;Nota'): ImportFile => {
  const parsed = parseCsv(`${header}\n${body}`);
  return { parsed, cols: detectColumns(parsed.header)!, dateOrder: 'dmy', accountOf: () => account };
};
const plan = (l: Ledger, ...files: ImportFile[]) =>
  planFiles(files, l.categories(), l.transactions(), { unknownCategory: 'create', accountIds: new Set(l.accounts().map((a) => a.id)) });
const run = (l: Ledger, ...files: ImportFile[]) => l.commitImport({ items: plan(l, ...files).flatMap((p) => p.items) }, { skipDuplicates: true });

async function setup() {
  const clock = fakeClock();
  const { ledger } = await newLedger(clock.now);
  const a = ledger.saveAccount({ name: 'Banca A', openingCents: 0, since: '2026-01-01' }).id;
  const b = ledger.saveAccount({ name: 'Banca B', openingCents: 0, since: '2026-01-01' }).id;
  return { ledger, clock, a, b };
}

describe('importazione: conto', () => {
  it('assegna il conto scelto, e senza scelta non ne mette nessuno', async () => {
    const { ledger, a } = await setup();
    run(ledger, file('01/11/2026;-5;bar', a));
    run(ledger, file('02/11/2026;-6;bar'));
    expect(ledger.transactions().map((t) => t.accountId)).toEqual([undefined, a]);
  });

  it('un conto eliminato nel frattempo non resta sui movimenti', async () => {
    const { ledger, a } = await setup();
    const p = plan(ledger, file('01/11/2026;-5;bar', a));
    ledger.deleteAccount(a);
    ledger.commitImport(p[0]!, { skipDuplicates: true });
    expect(ledger.transactions()[0]!.accountId).toBeUndefined();
  });
});

describe('importazione: doppioni', () => {
  it('riconosce il movimento anche se la categoria è stata cambiata o la nota differisce per maiuscole e spazi', async () => {
    const { ledger, a } = await setup();
    run(ledger, file('01/11/2026;-5;Bar  Centrale', a));
    ledger.updateTransaction(ledger.transactions()[0]!.id, { categoryId: 'cat-casa' });
    expect(plan(ledger, file('01/11/2026;-5;bar centrale', a))[0]!.items[0]!.duplicate).toBe(true);
  });

  it('stesso movimento su due conti: sono due; senza conto vale per qualsiasi conto', async () => {
    const { ledger, a, b } = await setup();
    run(ledger, file('01/11/2026;-5;bar', a));
    expect(plan(ledger, file('01/11/2026;-5;bar', b))[0]!.items[0]!.duplicate).toBe(false);
    expect(plan(ledger, file('01/11/2026;-5;bar'))[0]!.items[0]!.duplicate).toBe(true);
    run(ledger, file('02/11/2026;-5;bar'));
    expect(plan(ledger, file('02/11/2026;-5;bar', b))[0]!.items[0]!.duplicate).toBe(true);
    // Un movimento già presente giustifica una riga sola.
    expect(plan(ledger, file('02/11/2026;-5;bar\n02/11/2026;-5;bar', b))[0]!.items.map((i) => i.duplicate)).toEqual([true, false]);
  });

  it('senza nota la categoria del file conta ancora', async () => {
    const { ledger } = await setup();
    const h = 'Data;Importo;Categoria';
    run(ledger, file('01/11/2026;-5;Casa', undefined, h));
    expect(plan(ledger, file('01/11/2026;-5;Alimentari', undefined, h))[0]!.items[0]!.duplicate).toBe(false);
    expect(plan(ledger, file('01/11/2026;-5;Casa', undefined, h))[0]!.items[0]!.duplicate).toBe(true);
    expect(plan(ledger, file('01/11/2026;-5;'))[0]!.items[0]!.duplicate).toBe(true);
  });

  it('una categoria nuova usata solo da doppioni non viene creata', async () => {
    const { ledger } = await setup();
    run(ledger, file('01/11/2026;-5;bar'));
    const n = ledger.categories().length;
    expect(run(ledger, file('01/11/2026;-5;bar;Cani', undefined, 'Data;Importo;Nota;Categoria')).count).toBe(0);
    expect(ledger.categories()).toHaveLength(n);
  });

  it('"Trova doppioni" non confonde conti diversi e tiene la voce con il conto', async () => {
    const { ledger, a, b } = await setup();
    const x = { type: 'expense' as const, amountCents: 500, categoryId: 'cat-casa', date: '2026-11-01', note: 'x' };
    const bare = ledger.addTransaction(x);
    ledger.addTransaction({ ...x, accountId: a });
    const [g] = duplicateTransactions(ledger.transactions(), ledger.categories());
    expect(g!.extra).toEqual([bare.id]);
    ledger.deleteTransaction(bare.id);
    ledger.addTransaction({ ...x, accountId: b });
    expect(duplicateTransactions(ledger.transactions(), ledger.categories())).toEqual([]);
  });
});

describe('importazione: più file', () => {
  it('estratti sovrapposti dello stesso conto: i giorni in comune entrano una volta, le righe ripetute nello stesso file restano', async () => {
    const { ledger, a, b } = await setup();
    const one = '01/11/2026;-3;caffè\n01/11/2026;-3;caffè\n02/11/2026;-9;libro';
    const two = '01/11/2026;-3;caffè\n01/11/2026;-3;caffè\n03/11/2026;-4;pane';
    expect(run(ledger, file(one, a), file(two, a), file(one, b)).count).toBe(7);
    expect(ledger.transactions().filter((t) => t.accountId === a)).toHaveLength(4);
    expect(run(ledger, file(two, a), file(one, a), file(one, b)).count).toBe(0);
  });

  it('la stessa categoria nuova in due file si crea una volta sola; se qualcosa fallisce non entra nulla', async () => {
    const { ledger } = await setup();
    const h = 'Data;Importo;Nota;Categoria';
    const plans = plan(ledger, file('01/11/2026;-3;a;Cani', undefined, h), file('02/11/2026;-3;b;cani', undefined, h));
    const items = plans.flatMap((p) => p.items);
    const cats = ledger.categories().length;
    expect(() => ledger.commitImport({ items: [...items, { ...items[0]!, amountCents: 0 }] }, { skipDuplicates: true })).toThrow();
    expect([ledger.categories().length, ledger.transactions().length]).toEqual([cats, 0]);
    ledger.commitImport({ items }, { skipDuplicates: true });
    expect([ledger.categories().length, ledger.transactions().length]).toEqual([cats + 1, 2]);
  });
});

describe('annulla importazione', () => {
  it('toglie solo i movimenti importati e non modificati, e archivia le categorie rimaste vuote', async () => {
    const { ledger, clock } = await setup();
    const mine = ledger.addTransaction({ type: 'expense', amountCents: 100, categoryId: 'cat-casa', date: '2026-11-01', note: 'mia' });
    const h = 'Data;Importo;Nota;Categoria';
    const { receipt } = run(ledger, file('01/11/2026;-3;a;Cani\n01/11/2026;-4;b;Gatti\n01/11/2026;-5;c;Gatti', undefined, h));
    const later = ledger.addTransaction({ type: 'expense', amountCents: 100, categoryId: 'cat-casa', date: '2026-11-01', note: 'dopo' });
    clock.advance();
    const b = ledger.transactions().find((t) => t.note === 'b')!;
    ledger.updateTransaction(b.id, { note: 'b corretta' });
    expect(ledger.importedBy(receipt!)).toMatchObject({ edited: 1, untouched: { length: 2 } });
    expect(ledger.undoImport(receipt!)).toBe(2);
    expect(ledger.transactions().map((t) => t.id).sort()).toEqual([mine.id, later.id, b.id].sort());
    const state = (n: string) => ledger.categories().find((c) => c.name === n)?.archived;
    expect([state('Cani') ?? true, state('Gatti')]).toEqual([true, false]);
    expect(ledger.undoImport(receipt!)).toBe(0);
    // Dopo l'annullamento lo stesso file si può reimportare.
    expect(run(ledger, file('01/11/2026;-3;a;Cani', undefined, h)).count).toBe(1);
  });

  it('non tocca movimenti di altri dispositivi creati negli stessi istanti', async () => {
    const { ledger, clock } = await setup();
    const other = (await newLedger(clock.now)).ledger;
    other.addTransaction({ type: 'expense', amountCents: 100, categoryId: 'cat-casa', date: '2026-11-01' });
    const { receipt } = run(ledger, file('01/11/2026;-3;a\n01/11/2026;-4;b\n01/11/2026;-5;c'));
    ledger.applyRemote(other.getSnapshot());
    expect(ledger.undoImport(receipt!)).toBe(3);
    expect(ledger.transactions()).toHaveLength(1);
  });
});
