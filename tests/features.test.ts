import { describe, expect, it } from 'vitest';
import { PassphraseCipher, passphraseMaterial, utf8 } from '../src/core/crypto';
import { compareByCategory, frequentExpenses } from '../src/core/stats';
import type { Transaction } from '../src/core/types';
import { backupDue } from '../src/ui/reminders';

const tx = (date: string, amountCents: number, categoryId = 'cat-bar', note = 'caffè', extra: Partial<Transaction> = {}) =>
  ({ id: `${date}-${amountCents}-${note}-${Math.random()}`, type: 'expense', amountCents, categoryId, date, note, createdAt: '', updatedAt: '', ...extra }) as Transaction;

describe('chiave ricordata', () => {
  it('apre gli stessi dati della passphrase e non è estraibile', async () => {
    const material = await passphraseMaterial('una frase di prova');
    expect(material.extractable).toBe(false);
    const blob = await new PassphraseCipher('una frase di prova', 1000).encrypt(utf8.enc('ciao'));
    expect(utf8.dec(await new PassphraseCipher(material, 1000).decrypt(blob))).toBe('ciao');
    const back = await new PassphraseCipher(material, 1000).encrypt(utf8.enc('ok'));
    expect(utf8.dec(await new PassphraseCipher('una frase di prova', 1000).decrypt(back))).toBe('ok');
  });
});

describe('spese frequenti e confronti', () => {
  it('propone solo le spese ripetute di recente, non le ricorrenze', () => {
    const list = [
      tx('2026-12-01', 120), tx('2026-12-02', 120), tx('2026-12-03', 120),
      tx('2026-12-04', 900, 'cat-casa', 'una volta'),
      tx('2025-01-01', 500, 'cat-auto', 'vecchia'), tx('2025-01-02', 500, 'cat-auto', 'vecchia'), tx('2025-01-03', 500, 'cat-auto', 'vecchia'),
      ...[1, 2, 3].map((d) => tx(`2026-12-0${d}`, 700, 'cat-casa', 'affitto', { recurringId: 'r' })),
    ];
    expect(frequentExpenses(list, '2026-12-23').map((f) => [f.note, f.count])).toEqual([['caffè', 3]]);
  });
  it('ordina per variazione, comprese le categorie sparite', () => {
    const list = [tx('2026-11-01', 1000, 'a'), tx('2026-12-01', 1500, 'a'), tx('2026-11-01', 3000, 'b')];
    const rows = compareByCategory(list, 'expense', { from: '2026-12-01', to: '2026-12-31' }, { from: '2026-11-01', to: '2026-11-31' });
    expect(rows.map((r) => [r.categoryId, r.deltaCents])).toEqual([['b', -3000], ['a', 500]]);
  });
  it('il promemoria del backup richiede un po’ di movimenti', () => {
    expect(backupDue(5)).toBe(false);
    expect(backupDue(50)).toBe(true);
  });
});
