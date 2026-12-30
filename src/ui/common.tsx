import { forwardRef, useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { addMonths, monthLabel, monthName, todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { formatCents } from '../core/money';
import type { Category } from '../core/types';
import { CategoryIcon, Icon } from './icons';
import { categoryName, coreMessage, langOf, translator, type TFn } from '../i18n';

/** Traduttore nella lingua dei dati (impostazione "locale"). */
export const useT = (ledger: Ledger): TFn => translator(langOf(ledger.settings.locale));

/** Importo diviso in parte grande (intero, con eventuale simbolo iniziale) e parte piccola (decimali e simbolo finale). */
export function moneyParts(ledger: Ledger, cents: number): { main: string; rest: string } {
  const parts = new Intl.NumberFormat(ledger.settings.locale, { style: 'currency', currency: ledger.settings.currency, useGrouping: 'always' as unknown as boolean }).formatToParts(cents / 100);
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
  const [picking, setPicking] = useState(false);
  return (
    <div className="monthnav">
      <button className="iconbtn" aria-label={t('common.prevMonth')} onClick={() => onChange(addMonths(month, -1))}><Icon name="chevron-left" size={20} /></button>
      <button className="pick" aria-haspopup="dialog" onClick={() => setPicking(true)}><strong>{monthLabel(month, locale)}</strong><span className="caret" aria-hidden="true">▾</span></button>
      <button className="iconbtn" aria-label={t('common.nextMonth')} onClick={() => onChange(addMonths(month, 1))}><Icon name="chevron-right" size={20} /></button>
      {picking && <MonthPicker month={month} locale={locale} onClose={() => setPicking(false)} onPick={(m) => { onChange(m); setPicking(false); }} />}
    </div>
  );
}

/** Mese e anno scelti direttamente, senza scorrere. */
function MonthPicker({ month, locale, onPick, onClose }: { month: string; locale: string; onPick: (m: string) => void; onClose: () => void }) {
  const t = translator(langOf(locale));
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const now = todayISO().slice(0, 7);
  return (
    <Sheet title={t('mp.title')} onClose={onClose}>
      <div className="monthnav year">
        <button className="iconbtn" aria-label={t('common.prevYear')} onClick={() => setYear(year - 1)}><Icon name="chevron-left" size={20} /></button>
        <strong>{year}</strong>
        <button className="iconbtn" aria-label={t('common.nextYear')} onClick={() => setYear(year + 1)}><Icon name="chevron-right" size={20} /></button>
      </div>
      <div className="monthgrid">
        {Array.from({ length: 12 }, (_, i) => {
          const m = `${year}-${String(i + 1).padStart(2, '0')}`;
          return <button key={m} className="chip" aria-pressed={m === month} aria-label={monthLabel(m, locale)} onClick={() => onPick(m)}>{monthName(i + 1, locale, 'short').replace('.', '')}</button>;
        })}
      </div>
      <div className="row wrap">
        <button className="btn" onClick={() => onPick(now)}>{t('mp.today')}</button>
        <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
      </div>
    </Sheet>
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

/** Sceglie file con un pulsante come gli altri, invece del campo del browser. Il campo vero resta, nascosto, per tastiera e lettori di schermo. */
export const FileButton = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; showName?: boolean }>(function FileButton({ label, showName, onChange, disabled, ...rest }, ref) {
  const [names, setNames] = useState('');
  return (
    <div className="filepick">
      <label className={`btn${disabled ? ' off' : ''}`}>
        {label}
        <input
          {...rest}
          ref={ref}
          type="file"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            setNames([...(e.target.files ?? [])].map((f) => f.name).join(', '));
            onChange?.(e);
          }}
        />
      </label>
      {showName && names && <span className="muted small">{names}</span>}
    </div>
  );
});
