import { useState } from 'react';
import { monthRange, todayISO } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { budgetStatuses, frequentExpenses, totals, type BudgetStatus, type FrequentExpense } from '../../core/stats';
import type { TFn } from '../../i18n';
import type { Transaction } from '../../core/types';
import { backupDue, snoozeBackup } from '../reminders';
import { MonthNav, categoryName, money, moneyParts, useT } from '../common';
import { budgetName } from './Budget';
import { TxRow } from './Transactions';

export function Overview({
  ledger,
  month,
  onMonth,
  onEdit,
  onOpenBudget,
  onOpenTransactions,
  onOpenBackup,
  onQuickAdded,
}: {
  ledger: Ledger;
  month: string;
  onMonth: (m: string) => void;
  onEdit: (tx: Transaction) => void;
  onOpenBudget: () => void;
  onOpenTransactions: () => void;
  onOpenBackup?: () => void;
  onQuickAdded?: (id: string) => void;
}) {
  const t = useT(ledger);
  const txs = ledger.transactions();
  const { from, to } = monthRange(month);
  const tot = totals(txs, from, to);
  const all = budgetStatuses(ledger.budgets(), txs, month);
  const sorted = [...all].sort((a, b) => b.ratio - a.ratio);
  const main = all.find((b) => b.budget.categoryId === null) ?? sorted[0];
  const minis = sorted.filter((b) => b !== main).slice(0, 3);
  const recent = txs.filter((x) => x.date >= from && x.date <= to).slice(0, 7);
  const bal = moneyParts(ledger, tot.netCents);
  const today = todayISO();
  const usable = new Set(ledger.categories().filter((c) => !c.archived).map((c) => c.id));
  const quick = frequentExpenses(txs, today).filter((f) => usable.has(f.categoryId)).slice(0, 4);
  const [, setSnoozed] = useState(0);
  const needBackup = backupDue(txs.length);
  const quickAdd = (f: FrequentExpense) => {
    const tx = ledger.addTransaction({ type: 'expense', amountCents: f.amountCents, categoryId: f.categoryId, date: today, note: f.note, ...(f.payment ? { payment: f.payment } : {}) });
    onQuickAdded?.(tx.id);
  };

  return (
    <div className="home">
      <div className="home-l">
        <h1 className="sr-only">{t('nav.home')}</h1>
        <MonthNav month={month} onChange={onMonth} locale={ledger.settings.locale} />
        <section className="balance" aria-label={t('ov.balance')}>
          <div className="cap">{t('ov.balance')}</div>
          <div className="bignum num">{bal.main}<small>{bal.rest}</small></div>
        </section>
        {needBackup && (
          <div className="notice">
            <span>{t('ov.backupDue')}</span>
            <span className="actions">
              <button className="btn sm primary" onClick={onOpenBackup}>{t('ov.backupGo')}</button>
              <button className="btn sm" onClick={() => { snoozeBackup(); setSnoozed((n) => n + 1); }}>{t('ov.later')}</button>
            </span>
          </div>
        )}
        {quick.length > 0 && (
          <section aria-label={t('ov.quick')}>
            <h2>{t('ov.quick')}</h2>
            <div className="quick">
              {quick.map((f) => {
                const label = f.note || categoryName(t, ledger.category(f.categoryId));
                return (
                  <button key={`${f.categoryId}|${f.amountCents}|${f.note}|${f.payment ?? ''}`} className="btn" onClick={() => quickAdd(f)}>
                    <span>{label}</span>
                    <strong className="num">{money(ledger, f.amountCents)}</strong>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <dl className="flows">
          <div><dt>{t('common.income')}</dt><dd className="num">+{money(ledger, tot.incomeCents)}</dd></div>
          <div><dt>{t('common.expenses')}</dt><dd className="num">−{money(ledger, tot.expenseCents)}</dd></div>
        </dl>

        <section aria-label={t('nav.budget')}>
          {main ? (
            <>
              <div className="meter-head">
                <span>{budgetName(ledger, main.budget.categoryId, t)}</span>
                <strong className={main.state === 'ok' ? 'ok' : ''}>{Math.round(main.ratio * 100)}%</strong>
              </div>
              <Meter s={main} t={t} />
              <div className="meter-foot num">
                <span>{t('bu.spentOf', { spent: money(ledger, main.spentCents), limit: money(ledger, main.budget.amountCents) })}</span>
                <span>{main.remainingCents >= 0 ? t('bu.left', { amount: money(ledger, main.remainingCents) }) : t('bu.exceeded', { amount: money(ledger, -main.remainingCents) })}</span>
              </div>
              {minis.length > 0 && (
                <div className="minis">
                  {minis.map((s) => (
                    <div className="mini" key={s.budget.id}>
                      <div className="row between"><span className="t">{budgetName(ledger, s.budget.categoryId, t)}</span><span className={`badge ${s.state}`}>{t(`bu.${s.state}`)}</span></div>
                      <Meter s={s} t={t} />
                      <div className="meter-foot num">
                        <span>{t('bu.spentOf', { spent: money(ledger, s.spentCents), limit: money(ledger, s.budget.amountCents) })}</span>
                        <span>{s.remainingCents >= 0 ? t('bu.left', { amount: money(ledger, s.remainingCents) }) : t('bu.exceeded', { amount: money(ledger, -s.remainingCents) })}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn" onClick={onOpenBudget}>{t('ov.manage')}</button>
            </>
          ) : (
            <>
              <p className="muted">{t('ov.noBudget')}</p>
              <button className="btn" onClick={onOpenBudget}>{t('ov.manage')}</button>
            </>
          )}
        </section>
      </div>

      <div className="home-r">
        <div className="row between block-head">
          <h2>{t('ov.recent')}</h2>
          <button className="btn" onClick={onOpenTransactions}>{t('ov.seeAll')}</button>
        </div>
        {recent.length === 0 ? (
          <p className="empty">{t('ov.empty')}</p>
        ) : (
          <div className="txlist">{recent.map((x) => <TxRow key={x.id} ledger={ledger} tx={x} onClick={() => onEdit(x)} />)}</div>
        )}
      </div>
    </div>
  );
}

function Meter({ s, t }: { s: BudgetStatus; t: TFn }) {
  const pct = Math.round(s.ratio * 100);
  return (
    <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-valuetext={`${t('bu.usedAria', { pct })}, ${t(`bu.${s.state}`)}`}>
      <b className={s.state} style={{ width: `${Math.min(100, s.ratio * 100)}%` }} />
      <u aria-hidden="true" />
    </div>
  );
}
