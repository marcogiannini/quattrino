import { useMemo, useState } from 'react';
import { addMonths, monthLabel } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { monthlySeries, sumByCategory, sumByPayment, sumByPerson, totals } from '../../core/stats';
import type { TxType } from '../../core/types';
import { MonthNav, money, useT } from '../common';
import { MonthCard } from './Compare';
import { AllYears, CompareYears, YearNav } from './Years';
import { history } from '../../core/years';
import { CategoryBars, MonthlyChart, PaymentBars, PersonBars } from '../charts';

type Period = 'month' | 'last3' | 'last6' | 'last12' | 'year' | 'all';

function bounds(period: Period, month: string, all: { from: string; to: string }): { from: string; to: string } {
  switch (period) {
    case 'month': return { from: month, to: month };
    case 'last3': return { from: addMonths(month, -2), to: month };
    case 'last6': return { from: addMonths(month, -5), to: month };
    case 'last12': return { from: addMonths(month, -11), to: month };
    case 'year': return { from: `${month.slice(0, 4)}-01`, to: `${month.slice(0, 4)}-12` };
    case 'all': return all;
  }
}

export function StatsScreen({ ledger, month, onMonth }: { ledger: Ledger; month: string; onMonth: (m: string) => void }) {
  const t = useT(ledger);
  const [tab, setTab] = useState<'summary' | 'compare'>('summary');
  const [chosen, setPeriod] = useState<Period>('month');
  const [type, setType] = useState<TxType>('expense');
  const txs = ledger.transactions();
  const past = useMemo(() => history(txs), [txs]);
  // Con un anno solo non c'è niente da confrontare.
  const several = past.years.length > 1;
  const period = chosen === 'all' && !several ? 'year' : chosen;
  const byYear = period === 'year' || period === 'all';
  const { from, to } = bounds(period, month, { from: `${past.years[0]}-${String(past.firstMonth).padStart(2, '0')}`, to: `${past.years[past.years.length - 1]}-12` });

  const data = useMemo(() => {
    const range = { from: `${from}-01`, to: `${to}-31` };
    // Con un solo mese il confronto mensile mostra comunque gli ultimi sei mesi.
    const series = period === 'month' ? monthlySeries(txs, addMonths(month, -5), month) : period === 'all' ? [] : monthlySeries(txs, from, to);
    return {
      tot: totals(txs, range.from, range.to),
      rows: sumByCategory(txs, type, range.from, range.to),
      pays: sumByPayment(txs, type, range.from, range.to),
      people: sumByPerson(txs, ledger.personIds(), type, range.from, range.to),
      series,
    };
  }, [ledger, txs, period, type, month, from, to]);

  const loc = ledger.settings.locale;
  const label = from === to ? monthLabel(from, loc) : `${monthLabel(from, loc)} – ${monthLabel(to, loc)}`;

  return (
    <>
      <h1>{t('st.title')}</h1>
      <div className="seg" role="group" aria-label={t('st.title')}>
        {(['summary', 'compare'] as const).map((x) => <button key={x} aria-pressed={tab === x} onClick={() => setTab(x)}>{t(`st.tab.${x}`)}</button>)}
      </div>
      {tab === 'compare' && (
        <>
          <MonthNav month={month} onChange={onMonth} locale={loc} />
          <div className="cards">
            <MonthCard ledger={ledger} txs={txs} month={month} />
            {several && <CompareYears ledger={ledger} txs={txs} history={past} />}
          </div>
        </>
      )}
      {tab === 'summary' && <>
      {period === 'year' && <YearNav ledger={ledger} year={Number(month.slice(0, 4))} onChange={(y) => onMonth(`${y}-${month.slice(5)}`)} />}
      {!byYear && <MonthNav month={month} onChange={onMonth} locale={loc} />}
      <label>
        {t('st.period')}
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          <option value="month">{t('st.p.month')}</option>
          <option value="last3">{t('st.p.last3')}</option>
          <option value="last6">{t('st.p.last6')}</option>
          <option value="last12">{t('st.p.last12')}</option>
          <option value="year">{t('st.p.year')}</option>
          {several && <option value="all">{t('st.p.all')}</option>}
        </select>
      </label>
      <p className="muted small cap">{label}</p>

      <div className="grid3">
        <div className="stat"><div className="label">{t('common.income')}</div><div className="value num inc">{money(ledger, data.tot.incomeCents)}</div></div>
        <div className="stat"><div className="label">{t('common.expenses')}</div><div className="value num exp">{money(ledger, data.tot.expenseCents)}</div></div>
        <div className="stat"><div className="label">{t('st.diff')}</div><div className="value num">{money(ledger, data.tot.netCents)}</div></div>
      </div>

      <div className="cards">
      {period === 'all' ? (
        <AllYears ledger={ledger} txs={txs} history={past} onOpen={(y) => { onMonth(`${y}-${month.slice(5)}`); setPeriod('year'); window.scrollTo(0, 0); }} />
      ) : (
        <div className="card wide">
          <h2>{t('st.monthly')}</h2>
          <MonthlyChart ledger={ledger} series={data.series} />
        </div>
      )}

      <div className="card">
        <h2>{t('st.byCategory')}</h2>
        <div className="seg" role="group" aria-label={t('sheet.kind')}>
          <button aria-pressed={type === 'expense'} onClick={() => setType('expense')}>{t('common.expenses')}</button>
          <button aria-pressed={type === 'income'} onClick={() => setType('income')}>{t('common.income')}</button>
        </div>
        <CategoryBars ledger={ledger} rows={data.rows} />
      </div>

      {ledger.people().length > 0 && (
        <div className="card">
          <h2>{t('pe.stats')}</h2>
          <PersonBars ledger={ledger} rows={data.people} />
        </div>
      )}

      <div className="card">
        <h2>{t('st.byPayment')}</h2>
        <PaymentBars ledger={ledger} rows={data.pays} />
      </div>

      </div>
      </>}
    </>
  );
}
