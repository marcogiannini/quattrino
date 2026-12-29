import { useEffect, useMemo, useState } from 'react';
import { dateLabel, dayLabel, monthRange } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { movements, type Movement } from '../../core/movements';
import { PAYMENT_METHODS, type PaymentMethod, type Transaction, type Transfer } from '../../core/types';
import { CategoryDot, Icon, MonthNav, categoryName, money, useT } from '../common';
import { PAYMENT_ICON, paymentName } from '../pickers';
import { personName, personOptions } from '../People';

export function TxRow({ ledger, tx, onClick }: { ledger: Ledger; tx: Transaction; onClick: () => void }) {
  const t = useT(ledger);
  const c = ledger.category(tx.categoryId);
  const name = categoryName(t, c);
  const who = personName(ledger, t, tx.personId);
  const kind = tx.type === 'income' ? t('tx.incomeWord') : t('tx.expenseWord');
  return (
    <button className="tx" onClick={onClick} aria-label={t('tx.rowAria', { name: c ? name : t('tx.generic'), kind, amount: money(ledger, tx.amountCents) })}>
      <CategoryDot category={c} />
      <span className="grow">
        <div className="name">{name}{tx.recurringId && <span className="muted small" title={t('tx.recurringBadge')} aria-label={t('tx.recurringBadge')}> <Icon name="refresh-cw" size={13} /></span>}</div>
        {(tx.note || tx.payment || who) && (
          <div className="note">
            {who && <span className="pay"><Icon name="users" size={14} />{who}</span>}
            {tx.payment && <span className="pay"><Icon name={PAYMENT_ICON[tx.payment]} size={14} />{paymentName(t, tx.payment)}</span>}
            {tx.note && <span className="notetext">{tx.note}</span>}
          </div>
        )}
      </span>
      <span className={`num ${tx.type === 'income' ? 'inc' : 'exp'}`}>
        <strong>
          {tx.type === 'income' ? '+' : '−'}
          {money(ledger, tx.amountCents)}
        </strong>
      </span>
    </button>
  );
}

const accountName = (ledger: Ledger, id: string): string => ledger.account(id)?.name ?? '—';

/** Un trasferimento tra conti: senza segno e più tenue, perché non è né una spesa né un'entrata. */
export function TransferRow({ ledger, transfer, onClick }: { ledger: Ledger; transfer: Transfer; onClick: () => void }) {
  const t = useT(ledger);
  const name = `${accountName(ledger, transfer.fromId)} → ${accountName(ledger, transfer.toId)}`;
  return (
    <button className="tx transfer" onClick={onClick} aria-label={t('tx.rowAria', { name, kind: t('tr.name'), amount: money(ledger, transfer.amountCents) })}>
      <span className="dot" aria-hidden="true"><Icon name="arrow-left-right" size={22} /></span>
      <span className="grow">
        <div className="name">{name}</div>
        <div className="note"><span>{t('tr.name')}</span>{transfer.note && <span className="notetext">{transfer.note}</span>}</div>
      </span>
      <span className="num"><strong>{money(ledger, transfer.amountCents)}</strong></span>
    </button>
  );
}

export function MovementRow({ ledger, item, onEdit, onTransfer }: { ledger: Ledger; item: Movement; onEdit: (tx: Transaction) => void; onTransfer: (x: Transfer) => void }) {
  return item.kind === 'tx'
    ? <TxRow ledger={ledger} tx={item.tx} onClick={() => onEdit(item.tx)} />
    : <TransferRow ledger={ledger} transfer={item.transfer} onClick={() => onTransfer(item.transfer)} />;
}

/** Righe mostrate alla volta: la ricerca su tutto lo storico può trovarne migliaia. */
const PAGE = 100;

export function TransactionsScreen({
  ledger,
  month,
  onMonth,
  onEdit,
  onTransfer,
}: {
  ledger: Ledger;
  month: string;
  onMonth: (m: string) => void;
  onEdit: (tx: Transaction) => void;
  onTransfer: (x: Transfer) => void;
}) {
  const t = useT(ledger);
  const lc = ledger.settings.locale;
  const [type, setType] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [cat, setCat] = useState('all');
  const [pay, setPay] = useState<'all' | PaymentMethod | 'none'>('all');
  const [who, setWho] = useState('all');
  const [acc, setAcc] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const all = ledger.transactions();
  const transfers = ledger.transfers();
  const accounts = ledger.accounts();
  const needle = q.trim().toLocaleLowerCase(lc);
  const searching = needle !== '';
  const active = [type, cat, pay, who, acc].filter((x) => x !== 'all').length;

  const found = useMemo(() => {
    const { from, to } = monthRange(month);
    const people = ledger.personIds();
    const known = new Set(ledger.accounts().map((a) => a.id));
    // Con una ricerca si guarda tutto lo storico, non solo il mese mostrato.
    return all.filter(
      (x) =>
        (searching || (x.date >= from && x.date <= to)) &&
        (type === 'all' || x.type === type) &&
        (cat === 'all' || x.categoryId === cat) &&
        (pay === 'all' || (pay === 'none' ? x.payment === undefined : x.payment === pay)) &&
        (who === 'all' || (who === 'none' ? !x.personId || !people.has(x.personId) : x.personId === who)) &&
        (acc === 'all' || (acc === 'none' ? !x.accountId || !known.has(x.accountId) : x.accountId === acc)) &&
        (!searching || x.note.toLocaleLowerCase(lc).includes(needle) || categoryName(t, ledger.category(x.categoryId)).toLocaleLowerCase(lc).includes(needle)),
    );
  }, [all, month, type, cat, pay, who, acc, needle, searching, ledger, lc, t]);
  // Un trasferimento non ha categoria, metodo o persona: con quei filtri non compare.
  const moved = useMemo(() => {
    const { from, to } = monthRange(month);
    if ((type !== 'all' && type !== 'transfer') || cat !== 'all' || pay !== 'all' || who !== 'all' || acc === 'none') return [];
    return transfers.filter(
      (x) =>
        (searching || (x.date >= from && x.date <= to)) &&
        (acc === 'all' || x.fromId === acc || x.toId === acc) &&
        (!searching || [x.note, accountName(ledger, x.fromId), accountName(ledger, x.toId), t('tr.name')].some((v) => v.toLocaleLowerCase(lc).includes(needle))),
    );
  }, [transfers, month, type, cat, pay, who, acc, needle, searching, ledger, lc, t]);
  const rows = useMemo(() => movements(found, moved), [found, moved]);
  const groups = useMemo(() => {
    const byDay = new Map<string, Movement[]>();
    for (const x of rows.slice(0, limit)) {
      const day = byDay.get(x.date);
      if (day) day.push(x);
      else byDay.set(x.date, [x]);
    }
    return [...byDay.entries()];
  }, [rows, limit]);
  // Cambiando mese, ricerca o filtri si riparte dall'inizio dell'elenco.
  useEffect(() => setLimit(PAGE), [month, type, cat, pay, who, acc, needle]);
  const sum = (kind: 'income' | 'expense') => found.reduce((n, x) => (x.type === kind ? n + x.amountCents : n), 0);
  const income = sum('income');
  const expense = sum('expense');
  const reset = () => {
    setType('all');
    setCat('all');
    setPay('all');
    setWho('all');
    setAcc('all');
  };

  return (
    <>
      <h1>{t('tx.title')}</h1>
      {searching ? <p className="muted searchall">{t('tx.searchAll')}</p> : <MonthNav month={month} onChange={onMonth} locale={lc} />}
      <div className="row" style={{ marginBottom: 8 }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <input type="search" aria-label={t('tx.searchLabel')} placeholder={t('tx.searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="chip" aria-expanded={open} aria-pressed={active > 0} onClick={() => setOpen(!open)}>{t('tx.filters')}{active > 0 ? ` (${active})` : ''}</button>
      </div>
      {open && (
        <div className="card filters">
          <label>
            {t('tx.type')}
            <select value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              <option value="all">{t('tx.all')}</option>
              <option value="expense">{t('common.expenses')}</option>
              <option value="income">{t('common.income')}</option>
              {transfers.length > 0 && <option value="transfer">{t('tr.plural')}</option>}
            </select>
          </label>
          <label>
            {t('tx.category')}
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">{t('tx.allCats')}</option>
              {ledger.categories().map((c) => <option key={c.id} value={c.id}>{categoryName(t, c)}</option>)}
            </select>
          </label>
          <label>
            {t('tx.payment')}
            <select value={pay} onChange={(e) => setPay(e.target.value as typeof pay)}>
              <option value="all">{t('tx.allPay')}</option>
              {PAYMENT_METHODS.map((p) => <option key={p} value={p}>{paymentName(t, p)}</option>)}
              <option value="none">{t('sheet.payNone')}</option>
            </select>
          </label>
          {accounts.length > 0 && (
            <label>
              {t('ac.account')}
              <select value={acc} onChange={(e) => setAcc(e.target.value)}>
                <option value="all">{t('ac.all')}</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                <option value="none">{t('ac.none')}</option>
              </select>
            </label>
          )}
          {ledger.people().length > 0 && (
            <label>
              {t('pe.person')}
              <select value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="all">{t('pe.all')}</option>
                {personOptions(ledger, t).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                <option value="none">{t('pe.none')}</option>
              </select>
            </label>
          )}
          {active > 0 && <button className="btn" onClick={reset}>{t('tx.resetFilters')}</button>}
        </div>
      )}

      {rows.length === 0 ? <p className="empty">{t('tx.empty')}</p> : (
        <p className="muted small num" role="status">
          {rows.length === 1 ? t('tx.count1') : t('tx.count', { n: rows.length })}
          {(searching || active > 0) && income > 0 && ` · +${money(ledger, income)}`}
          {(searching || active > 0) && expense > 0 && ` · −${money(ledger, expense)}`}
        </p>
      )}
      {groups.map(([date, day]) => (
        <section className="daygroup" key={date}>
          <h3>{searching ? dateLabel(date, lc) : dayLabel(date, lc)}</h3>
          <div className="txlist">
            {day.map((x) => <MovementRow key={x.id} ledger={ledger} item={x} onEdit={onEdit} onTransfer={onTransfer} />)}
          </div>
        </section>
      ))}
      {rows.length > limit && <button className="btn" style={{ marginTop: 14 }} onClick={() => setLimit(limit + PAGE)}>{t('tx.more')}</button>}
    </>
  );
}
