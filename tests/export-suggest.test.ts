import { describe, expect, it } from 'vitest';
import { readXlsx, sheetToParsed } from '../src/core/xlsxImport';
import { suggestCategory } from '../src/core/suggest';
import { transactionsToXlsx } from '../src/core/xlsxExport';
import { newLedger } from './helpers';

async function sample() {
  const { ledger } = await newLedger();
  const [a, b] = ledger.categories().filter((c) => c.kind === 'expense');
  const add = (categoryId: string, note: string, amountCents = 1250, date = '2026-12-25') => ledger.addTransaction({ type: 'expense', amountCents, categoryId, date, note });
  return { ledger, a: a!.id, b: b!.id, add };
}

describe('categoria suggerita', () => {
  it('impara dalle note passate, senza badare ad accenti e maiuscole', async () => {
    const { ledger, a, b, add } = await sample();
    add(b, 'Farmacia comunale');
    add(a, 'Caffè al bar');
    const all = new Set([a, b]);
    expect(suggestCategory('farmacia', 'expense', ledger.transactions(), all)).toBe(b);
    expect(suggestCategory('CAFFE', 'expense', ledger.transactions(), all)).toBe(a);
    expect(suggestCategory('benzina', 'expense', ledger.transactions(), all)).toBeUndefined();
    expect(suggestCategory('farmacia', 'income', ledger.transactions(), all)).toBeUndefined();
    expect(suggestCategory('farmacia', 'expense', ledger.transactions(), new Set([a]))).toBeUndefined();
  });
});

describe('spesa divisa', () => {
  it('crea un movimento per parte e conserva il conto', async () => {
    const { ledger, a, b } = await sample();
    const account = ledger.saveAccount({ name: 'Contanti', openingCents: 0, since: '2026-01-01' });
    const base = { type: 'expense' as const, date: '2026-12-25', note: 'spesa', accountId: account.id };
    expect(ledger.addTransactions([{ ...base, categoryId: a, amountCents: 700 }, { ...base, categoryId: b, amountCents: 300 }])).toBe(2);
    expect(ledger.transactions().map((x) => x.accountId)).toEqual([account.id, account.id]);
  });
});

describe('esportazione Excel', () => {
  it('produce un file leggibile, con date e importi veri', async () => {
    const { ledger, a, add } = await sample();
    add(a, '=1+1 & <prova>', 1250, '2026-12-24');
    const [sheet] = await readXlsx(transactionsToXlsx(ledger.transactions(), ledger.categories()));
    const data = sheet!.rows;
    expect(data[0]).toContain('Importo');
    expect((data[1]![0] as Date).toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(data[1]![3]).toBe(-12.5);
    expect(data[1]![5]).toBe('=1+1 & <prova>');
    // Il file si può anche reimportare.
    expect(sheetToParsed(sheet!.rows)?.csv.rows).toHaveLength(1);
  });
});
