import { describe, expect, it } from 'vitest';
import type { Transaction, TxType } from '../src/core/types';
import { WHOLE_YEAR, commonSpan, compareYears, defaultYears, history, yearRows } from '../src/core/years';

let n = 0;
const tx = (date: string, amountCents: number, categoryId = 'cat-casa', type: TxType = 'expense'): Transaction => ({ id: `t${n++}`, type, amountCents, categoryId, date, note: '', createdAt: 'x', updatedAt: 'x' });

// 2024 da settembre, 2025 intero, 2026 in corso (oggi: 15 marzo).
const today = '2026-03-15';
const data = [
  tx('2024-09-10', 100), tx('2024-12-01', 300, 'cat-svago'),
  tx('2025-01-05', 1000), tx('2025-03-15', 200, 'cat-svago'), tx('2025-03-16', 5000), tx('2025-10-01', 400), tx('2025-05-01', 9000, 'cat-stipendio', 'income'),
  tx('2026-01-05', 900), tx('2026-03-01', 500, 'cat-svago'), tx('2026-06-01', 7000),
];
const h = history(data);

describe('statistiche per anno', () => {
  it('trova gli anni e il primo mese', () => {
    expect(h).toEqual({ years: [2024, 2025, 2026], firstMonth: 9 });
    expect(history([]).years).toEqual([]);
  });

  it('elenco: anno in corso sullo stesso periodo, nessuna percentuale su un anno incompleto', () => {
    const [a, b, c] = yearRows(data, h, today);
    expect(a).toMatchObject({ year: 2024, expenseCents: 400, fromMonth: 9, change: null, previousPartial: false });
    expect(b).toMatchObject({ expenseCents: 6600, incomeCents: 9000, netCents: 2400, change: null, previousPartial: true, fromMonth: null });
    // 1400 contro 1200 fino al 15 marzo; il totale comprende anche le spese già segnate per dopo.
    expect(c).toMatchObject({ expenseCents: 8400, samePeriod: true, previousPartial: false });
    expect(c!.change).toBeCloseTo(1400 / 1200 - 1);
  });

  it('un anno senza quello prima non ha confronto', () => {
    const gap = [tx('2022-01-01', 100), tx('2025-01-01', 100)];
    expect(yearRows(gap, history(gap), today).map((r) => [r.change, r.previousPartial])).toEqual([[null, false], [null, false]]);
  });

  it('propone gli ultimi due anni già cominciati', () => {
    expect(defaultYears(h, today)).toEqual([2026, 2025]);
    expect(defaultYears(h, '2025-02-01')).toEqual([2025, 2024]);
  });

  it('stesso periodo: oggi per l\'anno in corso, primo mese con dati se si confronta con un anno incompleto', () => {
    expect(commonSpan(h, [2026, 2025], today)).toEqual({ from: '01-01', to: '03-15' });
    expect(commonSpan(h, [2025, 2024], today)).toEqual({ from: '09-01', to: '12-31' });
    // Il 2024 è solo il terzo: non accorcia il confronto tra gli altri due.
    expect(commonSpan(h, [2026, 2025, 2024], today)).toEqual({ from: '01-01', to: '03-15' });
    // Settembre-dicembre 2024 e gennaio-marzo 2026 non hanno giorni in comune.
    expect(commonSpan(h, [2026, 2024], today)).toBeNull();
    expect(commonSpan({ years: [2023, 2024], firstMonth: 1 }, [2024, 2023], today)).toBeNull();
  });

  it('confronta totali, mesi e categorie', () => {
    const c = compareYears(data, h, [2026, 2025], 'expense', null, { from: '01-01', to: '03-15' }, today);
    expect(c.totals).toEqual([1400, 1200]);
    expect(c.months[0]).toEqual([900, 0, 500, ...Array(9).fill(null)]);
    expect(c.categories).toEqual([{ categoryId: 'cat-svago', cents: [500, 200] }, { categoryId: 'cat-casa', cents: [900, 1000] }]);
    expect(compareYears(data, h, [2026, 2025], 'expense', 'cat-svago', { from: '01-01', to: '03-15' }, today).totals).toEqual([500, 200]);
  });

  it('anni interi: niente zeri prima dei primi dati o nei mesi che devono arrivare', () => {
    const c = compareYears(data, h, [2026, 2025, 2024], 'expense', null, WHOLE_YEAR, today);
    expect(c.months[2]!.slice(0, 9)).toEqual([...Array(8).fill(null), 100]);
    expect(c.months[0]!.slice(2, 7)).toEqual([500, null, null, 7000, null]);
    expect(c.months[1]![1]).toBe(0);
    expect(c.totals).toEqual([8400, 6600, 400]);
  });
});
