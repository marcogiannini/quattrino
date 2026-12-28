import { useState } from 'react';
import { monthRange, todayISO } from '../../core/dates';
import { myPerson } from '../People';
import type { Ledger } from '../../core/ledger';
import { budgetStatuses, frequentExpenses, totals, type BudgetStatus, type FrequentExpense } from '../../core/stats';
import type { TFn } from '../../i18n';
import type { Transaction } from '../../core/types';
import { accountBalance, goalStatus, upcoming } from '../../core/planning';
import { dateLabel } from '../../core/dates';
import { backupDue, snoozeBackup } from '../reminders';
import { Icon, MonthNav, categoryName, money, moneyParts, useT } from '../common';
import { budgetName } from './Budget';
import { TxRow } from './Transactions';
import { Guide } from './Guide';

export function Overview({
  ledger,
  month,
  onMonth,
  onEdit,
  onOpenBudget,
  onOpenBill,
  onOpenTransactions,
  onOpenBackup,
  onQuickAdded,
  onOpenAccounts,
  onNew,
}: {
  ledger: Ledger;
  month: string;
  onMonth: (m: string) => void;
  onEdit: (tx: Transaction) => void;
  onOpenBudget: () => void;
  onOpenBill?: () => void;
  onOpenTransactions: () => void;
  onOpenBackup?: () => void;
  onQuickAdded?: (id: string) => void;
  onOpenAccounts?: () => void;
  onNew?: () => void;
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
  const accounts = ledger.accounts().map((a) => ({ a, balance: accountBalance(a, txs, ledger.transfers(), today) }));
  const soon = upcoming(ledger.recurring().filter((r) => ledger.category(r.categoryId)), ledger.getSnapshot().transactions, today);
  const due = soon.filter((u) => u.rule.type === 'expense').reduce((n, u) => n + u.rule.amountCents, 0);
  // Con i conti si parte dal saldo reale; altrimenti dal saldo del mese in corso.
  const base = accounts.length
    ? accounts.reduce((n, x) => n + x.balance, 0)
    : totals(txs, monthRange(today.slice(0, 7)).from, today).netCents;
  const goals = ledger.goals().slice(0, 3);
  const lc = ledger.settings.locale;
  const quickAdd = (f: FrequentExpense) => {
    const tx = ledger.addTransaction({ type: 'expense', amountCents: f.amountCents, categoryId: f.categoryId, date: today, note: f.note, ...(f.payment ? { payment: f.payment } : {}), ...(f.accountId && ledger.account(f.accountId) ? { accountId: f.accountId } : {}), personId: myPerson(ledger) || undefined });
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
        <button type="button" className="chip billopen" onClick={onOpenBill}><Icon name="users" size={18} /> {t('bill.open')}</button>
        <Guide ledger={ledger} onNew={onNew} onAccount={onOpenAccounts} onBudget={onOpenBudget} />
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
                  <button key={`${f.categoryId}|${f.amountCents}|${f.note}|${f.payment ?? ''}|${f.accountId ?? ''}`} className="btn" onClick={() => quickAdd(f)}>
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

        {accounts.length > 0 && (
          <section aria-label={t('ac.title')}>
            <h2>{t('ac.title')}</h2>
            <ul className="list">
              {accounts.map(({ a, balance }) => (
                <li key={a.id}><span className="grow">{a.name}</span><strong className="num">{money(ledger, balance)}</strong></li>
              ))}
            </ul>
            <button className="btn" onClick={onOpenAccounts}>{t('ac.manage')}</button>
          </section>
        )}

        {soon.length > 0 && (
          <section aria-label={t('up.title')}>
            <h2>{t('up.title')}</h2>
            <ul className="list">
              {soon.slice(0, 5).map((u) => (
                <li key={`${u.rule.id}-${u.date}`}>
                  <span className="grow">{u.rule.note || categoryName(t, ledger.category(u.rule.categoryId))}<span className="muted small"> · {dateLabel(u.date, lc)}</span></span>
                  <strong className="num">{u.rule.type === 'income' ? '+' : '−'}{money(ledger, u.rule.amountCents)}</strong>
                </li>
              ))}
            </ul>
            {soon.length > 5 && <p className="muted small">{t('up.more', { n: soon.length - 5 })}</p>}
            <p className="small">{t(accounts.length ? 'up.availableAccounts' : 'up.availableMonth', { amount: money(ledger, base - due), due: money(ledger, due) })}</p>
          </section>
        )}

        {goals.length > 0 && (
          <section aria-label={t('go.title')}>
            <h2>{t('go.title')}</h2>
            {goals.map((g) => {
              const s = goalStatus(g, today);
              return (
                <div key={g.id} className="goal">
                  <div className="row between"><span>{g.name}</span><strong>{Math.floor(s.ratio * 100)}%</strong></div>
                  <div className="track"><div className="fill" style={{ width: `${Math.min(100, s.ratio * 100)}%`, background: 'var(--accent)' }} /></div>
                </div>
              );
            })}
            <button className="btn" onClick={onOpenBudget}>{t('ov.manage')}</button>
          </section>
        )}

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
