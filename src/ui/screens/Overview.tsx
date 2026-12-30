import { useState, type CSSProperties } from 'react';
import { monthRange, todayISO } from '../../core/dates';
import { myPerson } from '../People';
import type { Ledger } from '../../core/ledger';
import { budgetStatuses, frequentExpenses, totals, type BudgetStatus, type FrequentExpense } from '../../core/stats';
import type { TFn } from '../../i18n';
import { movements } from '../../core/movements';
import type { Transaction, Transfer } from '../../core/types';
import { accountBalance, goalStatus, upcoming } from '../../core/planning';
import { dateLabel } from '../../core/dates';
import { backupDue, snoozeBackup } from '../reminders';
import { Icon, MonthNav, categoryName, money, moneyParts, useT } from '../common';
import { budgetName } from './Budget';
import { MovementRow } from './Transactions';
import { Guide } from './Guide';

export function Overview({
  ledger,
  month,
  onMonth,
  onEdit,
  onTransfer,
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
  onTransfer: (x: Transfer) => void;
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
  const inMonth = (x: { date: string }) => x.date >= from && x.date <= to;
  const recent = movements(txs.filter(inMonth), ledger.transfers().filter(inMonth)).slice(0, 7);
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
        <section className="card balance" aria-label={t('ov.balance')}>
          <div className="cap">{t('ov.balance')}</div>
          <div className="bignum num" style={{ '--fit': bal.main.length * 0.5 + bal.rest.length * 0.24 + 0.4 } as CSSProperties}>{bal.main}<small>{bal.rest}</small></div>
          <dl className="flows">
            <div><dt>{t('common.income')}</dt><dd className="num">+{money(ledger, tot.incomeCents)}</dd></div>
            <div><dt>{t('common.expenses')}</dt><dd className="num">−{money(ledger, tot.expenseCents)}</dd></div>
          </dl>
        </section>
        <div className="quickrow" role="group" aria-label={t('ov.quick')}>
          <button type="button" className="chip" onClick={onOpenBill}><Icon name="users" size={18} /> {t('bill.open')}</button>
            {quick.map((f) => {
                const label = f.note || categoryName(t, ledger.category(f.categoryId));
                return (
                  <button key={`${f.categoryId}|${f.amountCents}|${f.note}|${f.payment ?? ''}|${f.accountId ?? ''}`} className="chip" onClick={() => quickAdd(f)}>
                    <span className="what">{label}</span>
                    <span className="num">{money(ledger, f.amountCents)}</span>
                  </button>
                );
              })}
        </div>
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
        <section className="card" aria-label={t('nav.budget')}>
          <CardHead title={t('nav.budget')} action={t('ov.manage')} onClick={onOpenBudget} />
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
            </>
          ) : (
            <p className="muted">{t('ov.noBudget')}</p>
          )}
        </section>

        {(accounts.length > 0 || soon.length > 0) && (
          <section className="card" aria-label={t(accounts.length ? 'ac.title' : 'up.title')}>
            {accounts.length > 0 && (
              <>
            <CardHead title={t('ac.title')} action={t('ov.manage')} onClick={onOpenAccounts} />
            <ul className="list">
              {accounts.map(({ a, balance }) => (
                <li key={a.id}><span className="grow">{a.name}</span><strong className="num">{money(ledger, balance)}</strong></li>
              ))}
            </ul>
              </>
            )}
            {soon.length > 0 && (
              <>
            {accounts.length > 0 ? <h3 className="sub">{t('up.title')}</h3> : <h2>{t('up.title')}</h2>}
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
              </>
            )}
          </section>
        )}
      </div>

      <div className="home-r">
        <section className="card" aria-label={t('ov.recent')}>
          <CardHead title={t('ov.recent')} action={t('ov.seeAll')} onClick={onOpenTransactions} />
          {recent.length === 0 ? (
            <p className="empty">{t('ov.empty')}</p>
          ) : (
            <div className="txlist">{recent.map((x) => <MovementRow key={x.id} ledger={ledger} item={x} onEdit={onEdit} onTransfer={onTransfer} />)}</div>
          )}
        </section>

        {goals.length > 0 && (
          <section className="card" aria-label={t('go.title')}>
            <CardHead title={t('go.title')} action={t('ov.manage')} onClick={onOpenBudget} />
            {goals.map((g) => {
              const s = goalStatus(g, today);
              return (
                <div key={g.id} className="goal">
                  <div className="row between"><span>{g.name}</span><strong>{Math.floor(s.ratio * 100)}%</strong></div>
                  <div className="track"><div className="fill" style={{ width: `${Math.min(100, s.ratio * 100)}%`, background: 'var(--accent)' }} /></div>
                </div>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}

/** Titolo di un riquadro, con a destra il collegamento alla pagina completa. */
function CardHead({ title, action, onClick }: { title: string; action: string; onClick?: () => void }) {
  return (
    <div className="cardhead">
      <h2>{title}</h2>
      <button type="button" onClick={onClick} aria-label={`${title}: ${action}`}>{action} <Icon name="chevron-right" size={16} /></button>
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
