import { describe, expect, it } from 'vitest';
import { transactionsToCsv } from '../src/core/backup';
import { parseCsv, detectColumns, planImport, parsePayment } from '../src/core/csvImport';
import { DEFAULT_CATEGORIES } from '../src/core/defaults';
import { Ledger } from '../src/core/ledger';
import { parseSnapshot } from '../src/core/snapshot';
import { sumByPayment } from '../src/core/stats';
import { ValidationError } from '../src/core/types';
import { builtinAliases, translator } from '../src/i18n';
import { MemoryStorage } from '../src/storage/memory';
import { newLedger } from './helpers';

const base = { type: 'expense' as const, amountCents: 1250, categoryId: 'cat-alimentari', date: '2026-11-03' };

describe('metodi di pagamento', () => {
  it('si salvano, si cambiano e si tolgono; valori non validi sono rifiutati', async () => {
    const { ledger } = await newLedger();
    const tx = ledger.addTransaction({ ...base, payment: 'credit' });
    expect(tx.payment).toBe('credit');
    expect(ledger.updateTransaction(tx.id, { payment: 'cash' }).payment).toBe('cash');
    expect(ledger.updateTransaction(tx.id, { note: 'x' }).payment).toBe('cash'); // non toccato
    expect('payment' in ledger.updateTransaction(tx.id, { payment: undefined })).toBe(false); // tolto
    expect(() => ledger.addTransaction({ ...base, payment: 'bitcoin' as never })).toThrow(ValidationError);
  });

  it('sopravvivono a sincronizzazione/backup (parseSnapshot) e uno sconosciuto è un errore', async () => {
    const { ledger } = await newLedger();
    ledger.addTransaction({ ...base, payment: 'wallet' });
    const raw = JSON.parse(JSON.stringify(ledger.getSnapshot()));
    expect(Object.values(parseSnapshot(raw).transactions)[0]!.payment).toBe('wallet');
    Object.values<{ payment?: string }>(raw.transactions)[0]!.payment = 'oro';
    expect(() => parseSnapshot(raw)).toThrow();
  });

  it('le ricorrenze passano il metodo ai movimenti generati', async () => {
    const { ledger } = await newLedger();
    ledger.addRecurring({ ...base, note: 'Affitto', frequency: 'monthly', startDate: '2026-09-03', payment: 'direct-debit' });
    ledger.generateRecurring('2026-11-30');
    const txs = ledger.transactions();
    expect(txs).toHaveLength(3);
    expect(txs.every((x) => x.payment === 'direct-debit')).toBe(true);
  });

  it('statistiche per metodo: senza indicazione raggruppato a parte', async () => {
    const { ledger } = await newLedger();
    ledger.addTransaction({ ...base, amountCents: 3000, payment: 'cash' });
    ledger.addTransaction({ ...base, amountCents: 1000, payment: 'cash' });
    ledger.addTransaction({ ...base, amountCents: 1000 });
    const rows = sumByPayment(ledger.transactions(), 'expense', '2026-11-01', '2026-11-30');
    expect(rows.map((r) => [r.payment, r.totalCents, r.count])).toEqual([['cash', 4000, 2], [undefined, 1000, 1]]);
    expect(rows[0]!.share).toBeCloseTo(0.8);
  });

  it('CSV: esporta il metodo nella lingua scelta e lo reimporta', async () => {
    const { ledger } = await newLedger();
    ledger.addTransaction({ ...base, payment: 'transfer', note: 'n' });
    const csv = transactionsToCsv(ledger.transactions(), ledger.categories(), translator('en'));
    expect(csv).toContain('Date;Type;Category;Amount;Payment;Note');
    expect(csv).toContain(';Bank transfer;n');
    const parsed = parseCsv(csv.replace(/^﻿/, ''));
    const cols = detectColumns(parsed.header)!;
    expect(cols.payment).toBe(4);
    const plan = planImport(parsed, cols, ledger.categories(), [], { dateOrder: 'dmy', unknownCategory: 'fallback', aliases: builtinAliases() });
    expect(plan.items[0]!.payment).toBe('transfer');
    expect(parsePayment('Carta di credito')).toBe('credit');
    expect(parsePayment('Apple Pay')).toBe('wallet');
    expect(parsePayment('boh')).toBeUndefined();
  });
});

describe('categorie predefinite ampliate', () => {
  it('sono molte, con id e nomi unici, e coprono uscite ed entrate', () => {
    expect(DEFAULT_CATEGORIES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(DEFAULT_CATEGORIES.map((c) => c.id)).size).toBe(DEFAULT_CATEGORIES.length);
    expect(new Set(DEFAULT_CATEGORIES.map((c) => c.name)).size).toBe(DEFAULT_CATEGORIES.length);
    expect(DEFAULT_CATEGORIES.filter((c) => c.kind === 'income').length).toBeGreaterThanOrEqual(5);
    for (const id of ['cat-alimentari', 'cat-trasporti', 'cat-casa', 'cat-salute', 'cat-svago', 'cat-utenze', 'cat-altro-spese', 'cat-stipendio', 'cat-altre-entrate']) {
      expect(DEFAULT_CATEGORIES.some((c) => c.id === id)).toBe(true); // quelle storiche restano con lo stesso id
    }
  });

  it('un archivio vecchio le riceve all’apertura senza toccare dati e scelte dell’utente', async () => {
    const storage = new MemoryStorage();
    const old = await Ledger.open(storage);
    old.addTransaction({ ...base });
    old.setCategoryArchived('cat-svago', true);
    await old.flush();
    const st = structuredClone((await storage.load())!) as unknown as { snapshot: { schema: number; categories: Record<string, unknown> } };
    st.snapshot.schema = 2;
    for (const id of Object.keys(st.snapshot.categories)) if (!['cat-alimentari', 'cat-trasporti', 'cat-casa', 'cat-salute', 'cat-svago', 'cat-utenze', 'cat-altro-spese', 'cat-stipendio', 'cat-altre-entrate'].includes(id)) delete st.snapshot.categories[id];
    await storage.save(st as never);
    const ledger = await Ledger.open(storage);
    expect(ledger.categories().length).toBe(DEFAULT_CATEGORIES.length);
    expect(ledger.category('cat-svago')?.archived).toBe(true); // la scelta dell'utente resta
    expect(ledger.transactions()).toHaveLength(1);
    expect(ledger.category('cat-ristoranti')?.builtin).toBe(true);
    const again = await Ledger.open(storage);
    expect(again.categories().length).toBe(DEFAULT_CATEGORIES.length); // idempotente
  });

  it('il ripristino di un backup vecchio non cancella le categorie nuove', async () => {
    const { ledger } = await newLedger();
    const snap = JSON.parse(JSON.stringify(ledger.getSnapshot()));
    for (const id of ['cat-ristoranti', 'cat-auto']) delete snap.categories[id];
    ledger.replaceAll(parseSnapshot(snap));
    expect(ledger.category('cat-ristoranti')?.deleted).toBeUndefined();
    expect(ledger.categories().some((c) => c.id === 'cat-auto')).toBe(true);
  });
});
