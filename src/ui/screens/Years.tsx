import { useMemo, useState } from 'react';
import { dayMonthLabel, monthName, todayISO } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import type { Transaction, TxType } from '../../core/types';
import { MAX_YEARS, MIN_YEARS, WHOLE_YEAR, commonSpan, compareYears, defaultYears, yearRows, type History } from '../../core/years';
import { Icon, categoryName, money, useT } from '../common';
import { BarsChart, YearLines } from '../charts';

const SHOWN = 8;
const capital = (s: string, locale: string): string => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
const signed = (n: number, text: string): string => (n > 0 ? `+${text}` : n < 0 ? `−${text}` : text);
const percent = (x: number): string => {
  const p = Math.round(x * 100);
  return signed(p, `${Math.abs(p)}%`);
};

/** Frecce per scorrere gli anni. */
export function YearNav({ ledger, year, onChange }: { ledger: Ledger; year: number; onChange: (y: number) => void }) {
  const t = useT(ledger);
  return (
    <div className="monthnav year">
      <button className="iconbtn" aria-label={t('common.prevYear')} onClick={() => onChange(year - 1)}><Icon name="chevron-left" size={20} /></button>
      <strong>{year}</strong>
      <button className="iconbtn" aria-label={t('common.nextYear')} onClick={() => onChange(year + 1)}><Icon name="chevron-right" size={20} /></button>
    </div>
  );
}

/** Grafico ed elenco di tutti gli anni. */
export function AllYears({ ledger, txs, history, onOpen }: { ledger: Ledger; txs: readonly Transaction[]; history: History; onOpen: (y: number) => void }) {
  const t = useT(ledger);
  const loc = ledger.settings.locale;
  const today = todayISO();
  const rows = useMemo(() => yearRows(txs, history, today), [txs, history, today]);
  return (
    <>
      <div className="card wide">
        <h2>{t('st.yearly')}</h2>
        <BarsChart ledger={ledger} title={t('st.yearly')} points={rows.map((r) => ({ ...r, key: String(r.year), label: String(r.year), name: String(r.year) }))} />
      </div>
      <div className="card">
        <h2>{t('st.yearList')}</h2>
        <ul className="list">
          {[...rows].reverse().map((r) => (
            <li key={r.year}>
              <button className="rowbtn" onClick={() => onOpen(r.year)}>
                <span className="rowmain">
                  <strong className="big">{r.year}</strong>
                  <span className="small num">{t('common.income')} {money(ledger, r.incomeCents)}</span>
                  <span className="small num">{t('common.expenses')} {money(ledger, r.expenseCents)}</span>
                  {r.change !== null && <span className="muted small">{t(r.samePeriod ? 'st.y.changeSame' : 'st.y.change', { pct: percent(r.change), year: r.year - 1 })}</span>}
                  {r.previousPartial && <span className="muted small">{t('st.y.noCompare', { year: r.year - 1 })}</span>}
                  {r.fromMonth !== null && <span className="muted small">{t('st.y.from', { month: monthName(r.fromMonth, loc) })}</span>}
                </span>
                <strong className="num">{signed(r.netCents, money(ledger, Math.abs(r.netCents)))}</strong>
                <Icon name="chevron-right" size={20} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** Un importo per anno, con la differenza tra i due più recenti. */
function YearValues({ ledger, name, years, cents }: { ledger: Ledger; name: string; years: readonly number[]; cents: readonly (number | null)[] }) {
  const [a, b] = cents;
  const diff = a != null && b != null ? a - b : null;
  return (
    <span className="rowmain">
      <span className="yearhead">
        <strong>{name}</strong>
        {diff !== null && <strong className="num">{signed(diff, money(ledger, Math.abs(diff)))}{b! > 0 && ` (${percent(diff / b!)})`}</strong>}
      </span>
      <span className={years.length === 4 ? 'yearcols four' : 'yearcols'}>
        {years.map((y, i) => (
          <span key={y}><span className="muted small">{y}</span> <span className="num">{cents[i] == null ? '—' : money(ledger, cents[i]!)}</span></span>
        ))}
      </span>
    </span>
  );
}

/** Confronto tra due, tre o quattro anni, mese per mese e per categoria. */
export function CompareYears({ ledger, txs, history }: { ledger: Ledger; txs: readonly Transaction[]; history: History }) {
  const t = useT(ledger);
  const loc = ledger.settings.locale;
  const today = todayISO();
  const [picked, setPicked] = useState<number[] | null>(null);
  const [type, setType] = useState<TxType>('expense');
  const [category, setCategory] = useState('');
  const [same, setSame] = useState(true);
  const [all, setAll] = useState(false);

  const kept = (picked ?? []).filter((y) => history.years.includes(y));
  const years = kept.length >= MIN_YEARS ? kept : defaultYears(history, today);
  const key = years.join();
  const common = commonSpan(history, years, today);
  const span = same && common ? common : WHOLE_YEAR;
  const data = useMemo(
    () => {
      // La categoria scelta può sparire cambiando anni o periodo: in quel caso si torna al totale.
      const whole = compareYears(txs, history, years, type, null, span, today);
      const found = whole.categories.some((c) => c.categoryId === category);
      return { ...(found ? compareYears(txs, history, years, type, category, span, today) : whole), category: found ? category : '' };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txs, history, key, type, category, span.from, span.to, today],
  );

  const toggle = (y: number) => setPicked((years.includes(y) ? years.filter((x) => x !== y) : [...years, y]).sort((a, b) => b - a));
  const nameOf = (id: string) => categoryName(t, ledger.category(id));
  const options = data.categories.map((c) => ({ id: c.categoryId, name: nameOf(c.categoryId) })).sort((a, b) => a.name.localeCompare(b.name, loc));
  const partial = history.firstMonth > 1 && years.includes(history.years[0]!) && span.from === WHOLE_YEAR.from ? history.years[0]! : null;
  const rows = all ? data.categories : data.categories.slice(0, SHOWN);
  const months = Array.from({ length: 12 }, (_, m) => m).filter((m) => data.months.some((y) => y[m] !== null));

  return (
    <>
      <div className="card" id="compare-years">
        <h2>{t('cy.title')}</h2>
        <div className="yearpick" role="group" aria-label={t('cy.title')}>
          {[...history.years].reverse().map((y) => {
            const on = years.includes(y);
            return (
              <button key={y} aria-pressed={on} disabled={on ? years.length <= MIN_YEARS : years.length >= MAX_YEARS} onClick={() => toggle(y)}>{on ? '✓ ' : ''}{y}</button>
            );
          })}
        </div>
        {history.years.length > MIN_YEARS && <p className="muted small">{t('cy.pick')}</p>}
        <div className="seg" role="group" aria-label={t('sheet.kind')}>
          <button aria-pressed={type === 'expense'} onClick={() => setType('expense')}>{t('common.expenses')}</button>
          <button aria-pressed={type === 'income'} onClick={() => setType('income')}>{t('common.income')}</button>
        </div>
        <label>
          {t('cy.category')}
          <select value={data.category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t('cy.all')}</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        {common && (
          <label className="check">
            <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} />
            {t('cy.same', { from: dayMonthLabel(common.from, loc), to: dayMonthLabel(common.to, loc) })}
          </label>
        )}
        {data.categories.length === 0 ? <p className="empty">{t('st.none')}</p> : (
          <>
            <YearLines ledger={ledger} title={t('cy.title')} years={years} months={data.months} />
            <div className="yeartotal">
              <YearValues ledger={ledger} years={years} cents={data.totals} name={data.category ? nameOf(data.category) : t(type === 'expense' ? 'cy.totalExpense' : 'cy.totalIncome')} />
            </div>
            <p className="muted small">
              {t('cy.diff', { a: years[0]!, b: years[1]! })}
              {partial !== null && ` ${t('cy.partial', { year: partial, month: monthName(history.firstMonth, loc) })}`}
            </p>
          </>
        )}
      </div>
      {data.category === '' && rows.length > 0 && (
        <div className="card">
          <h2>{t('cy.changed')}</h2>
          <p className="muted small">{t('cy.diff', { a: years[0]!, b: years[1]! })} {t('cy.changedHelp')}</p>
          <ul className="list">
            {rows.map((c) => (
              <li key={c.categoryId}>
                <button className="rowbtn" onClick={() => { setCategory(c.categoryId); document.getElementById('compare-years')?.scrollIntoView({ block: 'start' }); }}>
                  <YearValues ledger={ledger} name={nameOf(c.categoryId)} years={years} cents={c.cents} />
                </button>
              </li>
            ))}
          </ul>
          {!all && data.categories.length > SHOWN && <button className="btn" onClick={() => setAll(true)}>{t('cy.more', { n: data.categories.length })}</button>}
        </div>
      )}
      {data.categories.length > 0 && (
        <details className="card fold">
          <summary><h2>{t('cy.months')}</h2></summary>
          <ul className="list">
            {months.map((m) => (
              <li key={m}><YearValues ledger={ledger} name={capital(monthName(m + 1, loc), loc)} years={years} cents={data.months.map((y) => y[m]!)} /></li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
