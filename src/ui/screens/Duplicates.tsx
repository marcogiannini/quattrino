import { useState } from 'react';
import { dateLabel } from '../../core/dates';
import { duplicateRules, duplicateTransactions } from '../../core/duplicates';
import type { Ledger } from '../../core/ledger';
import { categoryName, money, useT } from '../common';
import { confirmAction } from '../files';

/** Cerca i movimenti doppi e cancella solo quelli spuntati. */
export function DuplicatesPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [open, setOpen] = useState(false);
  /** Spunte cambiate a mano rispetto alla proposta. */
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState('');

  const categories = ledger.categories({ includeArchived: true });
  const groups = open ? duplicateTransactions(ledger.transactions(), categories) : [];
  const rules = open ? duplicateRules(ledger.recurring(), categories) : [];
  const rows = [
    ...groups.flatMap((g) => g.items.map((x) => ({ id: x.id, rule: false, date: x.date, income: x.type === 'income', cents: x.amountCents, cat: x.categoryId, note: x.note, on: g.extra.includes(x.id) }))),
    ...rules.flatMap((g) => g.items.map((x) => ({ id: x.id, rule: true, date: x.startDate, income: x.type === 'income', cents: x.amountCents, cat: x.categoryId, note: x.note, on: g.extra.includes(x.id) }))),
  ];
  const isOn = (r: (typeof rows)[number]) => picked[r.id] ?? r.on;
  const chosen = rows.filter(isOn);

  const remove = async () => {
    if (!(await confirmAction(t('dup.confirm', { n: chosen.length })))) return;
    for (const r of chosen) {
      if (r.rule) ledger.deleteRecurring(r.id);
      else ledger.deleteTransaction(r.id);
    }
    setPicked({});
    setMsg(t('dup.done', { n: chosen.length }));
  };

  return (
    <div className="card">
      <h2>{t('dup.title')}</h2>
      <p className="muted small">{t('dup.help')}</p>
      <button className="btn" type="button" onClick={() => { setOpen(true); setMsg(''); }}>{t('dup.find')}</button>
      {open && rows.length === 0 && <p className="muted small">{t('dup.none')}</p>}
      {rows.length > 0 && (
        <>
          <ul className="list">
            {rows.map((r) => {
              const cat = categories.find((c) => c.id === r.cat);
              return (
                <li key={r.id}>
                  <label className="grow small" style={{ display: 'flex', gap: 8, margin: 0 }}>
                    <input type="checkbox" style={{ width: 'auto' }} checked={isOn(r)} onChange={(e) => setPicked({ ...picked, [r.id]: e.target.checked })} />
                    <span className="grow">
                      {dateLabel(r.date, ledger.settings.locale)} · {cat ? categoryName(t, cat) : r.cat}
                      {r.note && ` · ${r.note}`}
                      {r.rule && ` · ${t('dup.rule')}`}
                    </span>
                    <span>{r.income ? '+' : '−'}{money(ledger, r.cents)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button className="btn primary" type="button" disabled={chosen.length === 0} onClick={() => void remove()}>{t('dup.remove', { n: chosen.length })}</button>
        </>
      )}
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  );
}
