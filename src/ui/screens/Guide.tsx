import { useState } from 'react';
import type { Ledger } from '../../core/ledger';
import { Icon, useT } from '../common';

const KEY = 'quattrino.guide';
/** Chi ha già registrato un po' di movimenti sa come funziona. */
const MAX_TX = 20;

const hidden = (): boolean => {
  try {
    return localStorage.getItem(KEY) === 'hidden';
  } catch {
    return false;
  }
};

/** I primi passi, finché non sono fatti tutti o l'utente non li nasconde. */
export function Guide({ ledger, onNew, onAccount, onBudget }: { ledger: Ledger; onNew?: () => void; onAccount?: () => void; onBudget: () => void }) {
  const t = useT(ledger);
  const [off, setOff] = useState(hidden);
  const n = ledger.transactions().length;
  const steps = [
    { key: 'gd.tx', done: n > 0, go: onNew },
    { key: 'gd.account', done: ledger.accounts().length > 0, go: onAccount },
    { key: 'gd.budget', done: ledger.budgets().length > 0, go: onBudget },
  ] as const;
  if (off || n >= MAX_TX || steps.every((s) => s.done)) return null;
  const hide = () => {
    setOff(true);
    try {
      localStorage.setItem(KEY, 'hidden');
    } catch {
      // Senza spazio locale la guida ricompare alla prossima apertura.
    }
  };
  return (
    <section className="card guide" aria-label={t('gd.title')}>
      <div className="row"><h2 className="grow">{t('gd.title')}</h2><button className="btn sm" onClick={hide}>{t('gd.hide')}</button></div>
      <ol className="list">
        {steps.map((s, i) => (
          <li key={s.key}>
            <button className="rowbtn" disabled={s.done} onClick={s.go}>
              <span className="step" aria-hidden="true">{s.done ? <Icon name="check" size={16} /> : i + 1}</span>
              <span className="rowmain">{t(s.key)}{s.done && <span className="sr-only"> ({t('gd.done')})</span>}</span>
              {!s.done && <Icon name="chevron-right" size={20} />}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
