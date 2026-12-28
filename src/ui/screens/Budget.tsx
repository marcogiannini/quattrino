import { useState, type FormEvent } from 'react';
import type { Ledger } from '../../core/ledger';
import { todayISO } from '../../core/dates';
import { centsToInput, parseAmountToCents } from '../../core/money';
import { averageSpend, budgetStatuses, type BudgetStatus } from '../../core/stats';
import type { TFn } from '../../i18n';
import { GoalsPanel } from './Goals';
import { CategoryIcon, Icon, MonthNav, categoryLabel, categoryName, errorText, money, useT } from '../common';

const COLOR = { ok: 'var(--text)', warning: 'var(--accent)', over: 'var(--accent)' } as const;

/** Testo (per le liste a tendina). */
export function budgetName(ledger: Ledger, categoryId: string | null, t: TFn): string {
  if (categoryId === null) return t('bu.total');
  const c = ledger.category(categoryId);
  return c ? categoryLabel(t, c) : categoryName(t, c);
}

/** Con icona (per l'elenco dei budget). */
function BudgetLabel({ ledger, categoryId }: { ledger: Ledger; categoryId: string | null }) {
  const t = useT(ledger);
  return (
    <span className="withicon">
      {categoryId === null ? <Icon name="receipt-euro" size={16} /> : <CategoryIcon category={ledger.category(categoryId)} size={16} />}{' '}
      {categoryId === null ? t('bu.total') : categoryName(t, ledger.category(categoryId))}
    </span>
  );
}

/** Barra di avanzamento; lo stato è espresso anche a parole, non solo con il colore. */
export function BudgetBar({ ledger, s }: { ledger: Ledger; s: BudgetStatus }) {
  const t = useT(ledger);
  return (
    <div>
      <div className="row between wrap">
        <BudgetLabel ledger={ledger} categoryId={s.budget.categoryId} />
        <span className={`badge ${s.state}`}>{t(`bu.${s.state}`)}</span>
      </div>
      <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(s.ratio * 100))} aria-label={t('bu.usedAria', { pct: Math.round(s.ratio * 100) })}>
        <div className="fill" style={{ width: `${Math.min(100, s.ratio * 100)}%`, background: COLOR[s.state] }} />
      </div>
      <div className="row between small muted num">
        <span>{t('bu.spentOf', { spent: money(ledger, s.spentCents), limit: money(ledger, s.budget.amountCents) })}</span>
        <span>{s.remainingCents >= 0 ? t('bu.left', { amount: money(ledger, s.remainingCents) }) : t('bu.exceeded', { amount: money(ledger, -s.remainingCents) })}</span>
      </div>
    </div>
  );
}

export function BudgetScreen({ ledger, month, onMonth }: { ledger: Ledger; month: string; onMonth: (m: string) => void }) {
  const t = useT(ledger);
  const statuses = budgetStatuses(ledger.budgets(), ledger.transactions(), month).sort((a, b) => b.ratio - a.ratio);
  const taken = new Set(ledger.budgets().map((b) => b.categoryId));
  const candidates: (string | null)[] = [null, ...ledger.categories({ includeArchived: false }).filter((c) => c.kind !== 'income').map((c) => c.id)];
  const [target, setTarget] = useState<string>('');
  const [amount, setAmount] = useState('');
  /** L'importo nel campo l'ha proposto l'app, non l'utente. */
  const [proposed, setProposed] = useState(false);
  const [error, setError] = useState('');

  const choose = (value: string) => {
    setTarget(value);
    // Quello che l'utente ha già scritto non si tocca.
    if (amount !== '' && !proposed) return;
    const id = value === '__total' ? null : value;
    const current = ledger.budgets().find((b) => b.categoryId === id)?.amountCents;
    const average = current === undefined ? averageSpend(ledger.transactions(), id, todayISO()) : null;
    const cents = current ?? average;
    setAmount(cents === null ? '' : centsToInput(cents));
    setProposed(average !== null);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(amount);
    if (cents === null) return setError(t('bu.amountInvalid'));
    try {
      ledger.setBudget(target === '' ? null : target === '__total' ? null : target, cents);
      setAmount('');
      setProposed(false);
      setError('');
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };

  return (
    <>
      <h1>{t('bu.title')}</h1>
      <MonthNav month={month} onChange={onMonth} locale={ledger.settings.locale} />
      <p className="muted small">{t('bu.note')}</p>

      {statuses.length === 0 ? (
        <p className="empty">{t('bu.empty')}</p>
      ) : (
        statuses.map((s) => (
          <div className="card" key={s.budget.id}>
            <BudgetBar ledger={ledger} s={s} />
            <div className="row" style={{ marginTop: 8 }}>
              <button
                className="btn"
                onClick={() => {
                  setTarget(s.budget.categoryId ?? '__total');
                  setAmount(centsToInput(s.budget.amountCents));
                  setProposed(false);
                }}
              >
                {t('common.edit')}
              </button>
              <button className="btn danger" onClick={() => ledger.removeBudget(s.budget.categoryId)}>{t('common.remove')}</button>
            </div>
          </div>
        ))
      )}

      <form className="card" onSubmit={save} noValidate>
        <h2>{t('bu.setTitle')}</h2>
        <label>
          {t('tx.category')}
          <select value={target} onChange={(e) => choose(e.target.value)}>
            <option value="" disabled>{t('bu.choose')}</option>
            {candidates.map((id) => (
              <option key={id ?? '__total'} value={id ?? '__total'}>
                {budgetName(ledger, id, t)}
                {taken.has(id) ? t('bu.taken') : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('bu.limit', { currency: ledger.settings.currency })}
          <input inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => { setAmount(e.target.value); setProposed(false); }} />
        </label>
        {proposed && <p className="muted small" role="status">{t('bu.average')}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={target === ''}>{t('bu.saveBtn')}</button>
      </form>

      <GoalsPanel ledger={ledger} />
    </>
  );
}
