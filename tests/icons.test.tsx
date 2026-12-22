import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../src/core/defaults';
import { App } from '../src/ui/App';
import { CategoryIcon, Icon, categoryLabel, iconNameFor } from '../src/ui/icons';
import { translator } from '../src/i18n';
import { todayISO } from '../src/core/dates';
import { newLedger } from './helpers';

describe('icone vettoriali', () => {
  it('ogni categoria predefinita ha un’icona vettoriale', () => {
    for (const c of DEFAULT_CATEGORIES) expect(iconNameFor(c), c.id).not.toBeNull();
  });
  it('le emoji scelte dall’utente restano com’erano; quella di default diventa l’icona "tag"', async () => {
    const { ledger } = await newLedger();
    const pets = ledger.addCategory({ name: 'Cani', kind: 'expense', icon: '🐶' });
    const plain = ledger.addCategory({ name: 'Varie', kind: 'expense' });
    expect(iconNameFor(pets)).toBeNull();
    expect(iconNameFor(plain)).toBe('tag');
    expect(renderToString(<CategoryIcon category={pets} />)).toContain('🐶');
    expect(renderToString(<CategoryIcon category={plain} />)).toContain('<svg');
    expect(categoryLabel(translator('it'), pets)).toBe('🐶 Cani');
    expect(categoryLabel(translator('it'), ledger.category('cat-casa')!)).toBe('Casa');
  });
  it('un’icona predefinita con emoji cambiata dall’utente non viene sostituita', async () => {
    const { ledger } = await newLedger();
    ledger.updateCategory('cat-casa', { icon: '🏡' });
    expect(iconNameFor(ledger.category('cat-casa'))).toBeNull();
  });
  it('l’icona è decorativa (nascosta agli screen reader) e usa il colore del testo', () => {
    const html = renderToString(<Icon name="house" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke="currentColor"');
    expect(html).toContain('<path');
  });
  it('l’app non mostra più emoji per navigazione e categorie predefinite', async () => {
    const { ledger } = await newLedger();
    ledger.addTransaction({ type: 'expense', amountCents: 500, categoryId: 'cat-alimentari', date: `${todayISO().slice(0, 7)}-01` });
    ledger.setBudget(null, 100000);
    const html = renderToString(<App ledger={ledger} />);
    expect(html.match(/<svg/g)!.length).toBeGreaterThan(8);
    for (const e of ['🏠', '🧾', '📊', '🎯', '⚙️', '🛒', '☁', '‹', '›']) expect(html).not.toContain(e);
  });
});
