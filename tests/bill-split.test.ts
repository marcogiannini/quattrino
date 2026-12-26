import { describe, expect, it } from 'vitest';
import { equalShares, settle, withTip } from '../src/core/billSplit';

describe('divisione del conto', () => {
  it('le quote sommano al totale', () => {
    expect(equalShares(1000, 3)).toEqual([334, 333, 333]);
    expect(withTip(5000, 10)).toBe(5500);
  });

  it('chi ha speso meno paga chi ha speso di più', () => {
    const r = settle(3, [{ payer: 0, amountCents: 9000 }, { payer: 1, amountCents: 3000 }]);
    expect(r.totalCents).toBe(12000);
    expect(r.payments).toEqual([
      { from: 2, to: 0, amountCents: 4000 },
      { from: 1, to: 0, amountCents: 1000 },
    ]);
  });

  it('nessun passaggio se si è pari o non ci sono spese', () => {
    expect(settle(2, [{ payer: 0, amountCents: 500 }, { payer: 1, amountCents: 500 }]).payments).toEqual([]);
    expect(settle(4, []).payments).toEqual([]);
  });
});
