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

/** Riepilogo del mese, rispetto al precedente. */
export function MonthCard({ ledger, txs, month }: { ledger: Ledger; txs: readonly Transaction[]; month: string }) {
  const t = useT(ledger);
  const prevMonth = addMonths(month, -1);
  const now = range(month, month);
  const prev = range(prevMonth, prevMonth);
  const spent = totals(txs, now.from, now.to).expenseCents;
  const before = totals(txs, prev.from, prev.to).expenseCents;
  const grown = compareByCategory(txs, 'expense', now, prev).filter((r) => r.deltaCents > 0).slice(0, 3);
  return (
    <div className="card">
      <h2>{t('cmp.month', { month: monthLabel(month, ledger.settings.locale) })}</h2>
      <p>
        {before === 0
          ? t('cmp.noPrevious', { now: money(ledger, spent) })
          : t(spent > before ? 'cmp.more' : spent < before ? 'cmp.less' : 'cmp.same', { now: money(ledger, spent), diff: money(ledger, Math.abs(spent - before)) })}
      </p>
      {grown.length > 0 && (
        <>
          <h3>{t('cmp.grown')}</h3>
          <Changes ledger={ledger} rows={grown} />
        </>
      )}
    </div>
  );
}
