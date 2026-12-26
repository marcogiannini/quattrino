import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Ledger } from '../src/core/ledger';
import { Conflicts } from '../src/ui/Conflicts';

const ledger = {
  settings: { locale: 'it-IT', currency: 'EUR' },
  category: () => ({ id: 'x', name: 'Spesa', builtin: false }),
  account: () => undefined,
} as unknown as Ledger;
const tx = { id: '1', updatedAt: 'a', type: 'expense' as const, amountCents: 3500, categoryId: 'x', date: '2026-12-20', note: 'Pizza', createdAt: 'a' };

describe('elenco dei conflitti', () => {
  it('mostra entrambe le versioni ed evidenzia le differenze', () => {
    const html = renderToStaticMarkup(
      <Conflicts ledger={ledger} log={[{ table: 'transactions', id: '1', local: tx, remote: { ...tx, amountCents: 4000 }, winner: 'local', detectedAt: 'b' }]} />,
    );
    expect(html).toContain('Pizza');
    expect(html).toMatch(/<mark>35,00/);
    expect(html).toMatch(/<mark>40,00/);
    expect(html).toContain('Ignora tutti');
  });
});
