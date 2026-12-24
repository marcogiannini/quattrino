import { describe, expect, it } from 'vitest';
import { duplicateTransactions } from '../src/core/duplicates';
import { newLedger } from './helpers';

const base = { type: 'expense' as const, amountCents: 900, categoryId: 'cat-alimentari', date: '2026-12-20', note: 'Taralli' };

describe('doppioni', () => {
  it('propone di togliere metà delle voci identiche e ignora quelle diverse', async () => {
    const { ledger } = await newLedger();
    for (let i = 0; i < 4; i++) ledger.addTransaction(base);
    ledger.addTransaction({ ...base, amountCents: 901 });
    const groups = duplicateTransactions(ledger.transactions(), ledger.categories());
    expect(groups).toHaveLength(1);
    expect(groups[0]!.items).toHaveLength(4);
    expect(groups[0]!.extra).toHaveLength(2);
    for (const id of groups[0]!.extra) ledger.deleteTransaction(id);
    expect(ledger.transactions()).toHaveLength(3);
  });
});
