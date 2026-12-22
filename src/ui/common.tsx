import { useEffect, type ReactNode } from 'react';
import { addMonths, monthLabel } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { formatCents } from '../core/money';
import type { Category } from '../core/types';
import { CategoryIcon, Icon } from './icons';
import { categoryName, coreMessage, langOf, translator, type TFn } from '../i18n';

/** Traduttore nella lingua dei dati (impostazione "locale"). */
export const useT = (ledger: Ledger): TFn => translator(langOf(ledger.settings.locale));

/** Importo diviso in parte grande (intero, con eventuale simbolo iniziale) e parte piccola (decimali e simbolo finale). */
export function moneyParts(ledger: Ledger, cents: number): { main: string; rest: string } {
  const parts = new Intl.NumberFormat(ledger.settings.locale, { style: 'currency', currency: ledger.settings.currency }).formatToParts(cents / 100);
  let main = '';
  let rest = '';
  let seenInteger = false;
  let tail = false;
  for (const p of parts) {
    if (p.type === 'integer' || p.type === 'group') seenInteger = true;
    if (p.type === 'decimal' || p.type === 'fraction' || (seenInteger && (p.type === 'currency' || p.type === 'literal'))) tail = true;
    if (tail) rest += p.value;
    else main += p.value;
  }
  return { main, rest };
}

export const money = (ledger: Ledger, cents: number): string =>
  formatCents(cents, ledger.settings.currency, ledger.settings.locale);

export function MonthNav({ month, onChange, locale }: { month: string; onChange: (m: string) => void; locale: string }) {
  const t = translator(langOf(locale));
  return (
    <div className="monthnav">
      <button className="iconbtn" aria-label={t('common.prevMonth')} onClick={() => onChange(addMonths(month, -1))}><Icon name="chevron-left" size={20} /></button>
      <strong>{monthLabel(month, locale)}</strong>
      <button className="iconbtn" aria-label={t('common.nextMonth')} onClick={() => onChange(addMonths(month, 1))}><Icon name="chevron-right" size={20} /></button>
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function CategoryDot({ category }: { category: Category | undefined }) {
  return (
    <span className="dot" aria-hidden="true">
      <CategoryIcon category={category} size={22} />
    </span>
  );
}

export const errorText = (e: unknown, ledger: Ledger): string =>
  e instanceof Error ? coreMessage(langOf(ledger.settings.locale), e.message) : useT(ledger)('common.unexpected');

export { categoryName };
export { CategoryIcon, Icon, categoryLabel } from './icons';
