import { useEffect, useState } from 'react';
import { equalShares, settle, withTip, type GroupExpense } from '../core/billSplit';
import type { Ledger } from '../core/ledger';
import { parseAmountToCents } from '../core/money';
import { Sheet, money, useT } from './common';

export interface BillDraft {
  amountCents: number;
  note: string;
}

interface Group {
  names: string[];
  expenses: { payer: number; what: string; amount: string }[];
}

const KEY = 'quattrino.comitiva';
const EMPTY: Group = { names: ['', ''], expenses: [] };

/** La comitiva resta solo su questo dispositivo, e non si salva se i dati sono protetti dalla passphrase. */
function loadGroup(keep: boolean): Group {
  try {
    const g = keep ? (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Group | null) : null;
    return g && Array.isArray(g.names) && Array.isArray(g.expenses) ? g : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function BillSplit({ ledger, keepLocal, onClose, onRecord }: { ledger: Ledger; keepLocal: boolean; onClose: () => void; onRecord: (draft: BillDraft) => void }) {
  const t = useT(ledger);
  const [mode, setMode] = useState<'quick' | 'group'>('quick');
  const [amount, setAmount] = useState('');
  const [people, setPeople] = useState(2);
  const [tip, setTip] = useState(0);
  const [group, setGroup] = useState<Group>(() => loadGroup(keepLocal));
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!keepLocal) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(group));
    } catch {
      /* spazio non disponibile: la comitiva vale finché la finestra resta aperta */
    }
  }, [group, keepLocal]);

  const share = async (text: string) => {
    setMessage('');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setMessage(t('bill.copied'));
      }
    } catch {
      /* condivisione annullata */
    }
  };

  const total = withTip(parseAmountToCents(amount) ?? 0, tip);
  const shares = equalShares(total, people);
  const low = shares[shares.length - 1]!;
  const higher = shares.filter((s) => s > low).length;

  const nameOf = (i: number) => group.names[i]?.trim() || (i === 0 ? t('bill.me') : t('bill.person', { n: i + 1 }));
  const expenses: GroupExpense[] = group.expenses.map((e) => ({ payer: e.payer, amountCents: parseAmountToCents(e.amount) ?? 0 }));
  const result = settle(group.names.length, expenses);
  const lines = result.payments.map((p) => t('bill.pays', { from: nameOf(p.from), to: nameOf(p.to), amount: money(ledger, p.amountCents) }));

  const setExpense = (i: number, patch: Partial<Group['expenses'][number]>) =>
    setGroup((g) => ({ ...g, expenses: g.expenses.map((e, j) => (j === i ? { ...e, ...patch } : e)) }));
  const removePerson = (i: number) =>
    setGroup((g) => ({
      names: g.names.filter((_, j) => j !== i),
      // Le spese di chi esce si tolgono; gli indici successivi scalano di uno.
      expenses: g.expenses.filter((e) => e.payer !== i).map((e) => (e.payer > i ? { ...e, payer: e.payer - 1 } : e)),
    }));

  return (
    <Sheet title={t('bill.open')} onClose={onClose}>
      <div className="seg" role="group" aria-label={t('bill.open')}>
        <button type="button" aria-pressed={mode === 'quick'} onClick={() => setMode('quick')}>{t('bill.quick')}</button>
        <button type="button" aria-pressed={mode === 'group'} onClick={() => setMode('group')}>{t('bill.group')}</button>
      </div>

      {mode === 'quick' ? (
        <>
          <label className="amount">
            {t('bill.total', { currency: ledger.settings.currency })}
            <input inputMode="decimal" autoFocus placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <div className="row billpeople field">
            <span>{t('bill.people')}</span>
            <span className="row">
              <button type="button" className="iconbtn" aria-label={t('bill.less')} disabled={people <= 2} onClick={() => setPeople((n) => n - 1)}>−</button>
              <strong className="billcount num">{people}</strong>
              <button type="button" className="iconbtn" aria-label={t('bill.more')} disabled={people >= 99} onClick={() => setPeople((n) => n + 1)}>+</button>
            </span>
          </div>
          <div className="field">
            <span className="field-label">{t('bill.tip')}</span>
            <div className="row wrap">
              {[0, 5, 10, 15].map((p) => (
                <button type="button" key={p} className="chip" aria-pressed={tip === p} onClick={() => setTip(p)}>{p}%</button>
              ))}
            </div>
          </div>
          {total > 0 && (
            <div className="card billresult" role="status">
              <div className="muted small">{t('bill.each')}</div>
              <div className="bignum num">{money(ledger, low)}</div>
              {higher > 0 && <p className="muted small">{t('bill.uneven', { n: higher, amount: money(ledger, low + 1), rest: money(ledger, low) })}</p>}
              <div className="row wrap">
                <button type="button" className="btn primary" onClick={() => onRecord({ amountCents: shares[0]!, note: t('bill.note', { n: people }) })}>{t('bill.record')}</button>
                <button type="button" className="btn" onClick={() => void share(t('bill.summary', { total: money(ledger, total), n: people, each: money(ledger, shares[0]!) }))}>{t('bill.share')}</button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <h3>{t('bill.names')}</h3>
          {group.names.map((name, i) => (
            <div className="row billrow" key={i}>
              <input aria-label={t('bill.person', { n: i + 1 })} placeholder={nameOf(i)} value={name} onChange={(e) => setGroup((g) => ({ ...g, names: g.names.map((x, j) => (j === i ? e.target.value : x)) }))} />
              {i > 1 && <button type="button" className="iconbtn" aria-label={t('bill.remove', { name: nameOf(i) })} onClick={() => removePerson(i)}>×</button>}
            </div>
          ))}
          <button type="button" className="chip" onClick={() => setGroup((g) => ({ ...g, names: [...g.names, ''] }))}>+ {t('bill.addPerson')}</button>

          <h3>{t('bill.expenses')}</h3>
          {group.expenses.map((e, i) => (
            <div className="billexpense" key={i}>
              <select aria-label={t('bill.payer')} value={e.payer} onChange={(ev) => setExpense(i, { payer: Number(ev.target.value) })}>
                {group.names.map((_, j) => (
                  <option key={j} value={j}>{nameOf(j)}</option>
                ))}
              </select>
              <input aria-label={t('bill.amount')} inputMode="decimal" placeholder="0,00" value={e.amount} onChange={(ev) => setExpense(i, { amount: ev.target.value })} />
              <input aria-label={t('bill.what')} placeholder={t('bill.what')} value={e.what} onChange={(ev) => setExpense(i, { what: ev.target.value })} />
              <button type="button" className="iconbtn" aria-label={t('bill.removeExpense')} onClick={() => setGroup((g) => ({ ...g, expenses: g.expenses.filter((_, j) => j !== i) }))}>×</button>
            </div>
          ))}
          <button type="button" className="chip" onClick={() => setGroup((g) => ({ ...g, expenses: [...g.expenses, { payer: 0, what: '', amount: '' }] }))}>+ {t('bill.addExpense')}</button>

          {result.totalCents > 0 && (
            <div className="card billresult" role="status">
              <div className="muted small">{t('bill.summaryTotal', { total: money(ledger, result.totalCents), each: money(ledger, result.shares[result.shares.length - 1]!) })}</div>
              <h3>{t('bill.result')}</h3>
              {lines.length ? <ul className="list">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p>{t('bill.even')}</p>}
              <div className="row wrap">
                <button type="button" className="btn primary" onClick={() => onRecord({ amountCents: result.shares[0]!, note: t('bill.groupNote') })}>{t('bill.record')}</button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void share([t('bill.summaryTotal', { total: money(ledger, result.totalCents), each: money(ledger, result.shares[result.shares.length - 1]!) }), ...(lines.length ? lines : [t('bill.even')])].join('\n'))}
                >
                  {t('bill.share')}
                </button>
              </div>
              <p className="muted small">{t('bill.meFirst')}</p>
            </div>
          )}
          {(group.expenses.length > 0 || group.names.some(Boolean)) && (
            <button type="button" className="btn danger" onClick={() => window.confirm(t('bill.clearAsk')) && setGroup(EMPTY)}>{t('bill.clear')}</button>
          )}
        </>
      )}
      {message && <p className="muted small" role="status">{message}</p>}
      <div className="row between">
        <button type="button" className="btn" onClick={onClose}>{t('common.close')}</button>
      </div>
    </Sheet>
  );
}
