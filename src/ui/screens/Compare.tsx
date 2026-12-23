import { addMonths, monthLabel } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { compareByCategory, totals, type CategoryChange } from '../../core/stats';
import type { Transaction } from '../../core/types';
import { categoryName, money, useT } from '../common';

const range = (from: string, to: string) => ({ from: `${from}-01`, to: `${to}-31` });

function Changes({ ledger, rows }: { ledger: Ledger; rows: CategoryChange[] }) {
  const t = useT(ledger);
  return (
    <ul className="list">
      {rows.map((r) => (
        <li key={r.categoryId}>
          <span className="grow">
            {categoryName(t, ledger.category(r.categoryId))}
            <span className="muted small num"> {money(ledger, r.previousCents)} → {money(ledger, r.currentCents)}</span>
          </span>
          <strong className={`num ${r.deltaCents > 0 ? 'exp' : 'inc'}`}>{r.deltaCents > 0 ? '+' : '−'}{money(ledger, Math.abs(r.deltaCents))}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Riepilogo del mese (rispetto al precedente) e confronto dell'anno con lo stesso periodo di quello prima. */
export function CompareCards({ ledger, txs, month }: { ledger: Ledger; txs: readonly Transaction[]; month: string }) {
  const t = useT(ledger);
  const loc = ledger.settings.locale;
  const prevMonth = addMonths(month, -1);
  const mNow = range(month, month);
  const mPrev = range(prevMonth, prevMonth);
  const spent = totals(txs, mNow.from, mNow.to).expenseCents;
  const spentPrev = totals(txs, mPrev.from, mPrev.to).expenseCents;
  const grown = compareByCategory(txs, 'expense', mNow, mPrev).filter((r) => r.deltaCents > 0).slice(0, 3);

  const year = Number(month.slice(0, 4));
  const yNow = range(`${year}-01`, month);
  const yPrev = range(`${year - 1}-01`, `${year - 1}-${month.slice(5, 7)}`);
  const total = totals(txs, yNow.from, yNow.to).expenseCents;
  const totalPrev = totals(txs, yPrev.from, yPrev.to).expenseCents;
  const years = compareByCategory(txs, 'expense', yNow, yPrev).slice(0, 8);

  const sentence = (now: number, before: number) =>
    before === 0
      ? t('cmp.noPrevious', { now: money(ledger, now) })
      : t(now > before ? 'cmp.more' : now < before ? 'cmp.less' : 'cmp.same', { now: money(ledger, now), diff: money(ledger, Math.abs(now - before)) });

  return (
    <>
      <div className="card">
        <h2>{t('cmp.month', { month: monthLabel(month, loc) })}</h2>
        <p>{sentence(spent, spentPrev)}</p>
        {grown.length > 0 && (
          <>
            <h3>{t('cmp.grown')}</h3>
            <Changes ledger={ledger} rows={grown} />
          </>
        )}
      </div>
      <div className="card">
        <h2>{t('cmp.year', { a: year - 1, b: year })}</h2>
        <p className="muted small">{t('cmp.yearHelp', { month: monthLabel(month, loc) })}</p>
        <p>{sentence(total, totalPrev)}</p>
        {totalPrev > 0 && <Changes ledger={ledger} rows={years} />}
      </div>
    </>
  );
}
