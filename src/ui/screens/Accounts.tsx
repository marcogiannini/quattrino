import { useState, type FormEvent } from 'react';
import { todayISO } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { centsToInput, parseAmountToCents } from '../../core/money';
import { accountBalance } from '../../core/planning';
import type { Account } from '../../core/types';
import { Sheet, errorText, money, useT } from '../common';
import { confirmAction } from '../files';

/** Menu per scegliere il conto; non compare finché non esiste almeno un conto. */
export function AccountSelect({ ledger, value, onChange }: { ledger: Ledger; value: string; onChange: (id: string) => void }) {
  const t = useT(ledger);
  const accounts = ledger.accounts();
  if (accounts.length === 0) return null;
  return (
    <label>
      {t('ac.account')}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('ac.none')}</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
  );
}

/** Come parseAmountToCents, ma accetta anche zero e importi negativi. */
function parseBalance(text: string): number | null {
  const raw = text.trim();
  const negative = raw.startsWith('-') || raw.startsWith('−');
  const body = negative ? raw.slice(1).trim() : raw;
  if (/^0([.,]0{1,2})?$/.test(body) || body === '') return 0;
  const cents = parseAmountToCents(body);
  return cents === null ? null : negative ? -cents : cents;
}

function AccountSheet({ ledger, account, onClose }: { ledger: Ledger; account?: Account; onClose: () => void }) {
  const t = useT(ledger);
  const [name, setName] = useState(account?.name ?? '');
  const [opening, setOpening] = useState(account ? (account.openingCents < 0 ? '-' : '') + centsToInput(Math.abs(account.openingCents)) : '');
  const [since, setSince] = useState(account?.since ?? todayISO());
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseBalance(opening);
    if (cents === null) return setError(t('sheet.amountInvalid'));
    try {
      ledger.saveAccount({ ...(account ? { id: account.id } : {}), name, openingCents: cents, since });
      onClose();
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };
  return (
    <Sheet title={account ? t('ac.edit') : t('ac.add')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label>{t('ac.name')}<input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t('ac.opening', { currency: ledger.settings.currency })}<input placeholder="0,00" value={opening} onChange={(e) => setOpening(e.target.value)} /></label>
        <label>{t('ac.since')}<input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          {account ? (
            <button type="button" className="btn danger" onClick={async () => {
              if (!(await confirmAction(t('ac.delete')))) return;
              ledger.deleteAccount(account.id);
              onClose();
            }}>{t('common.delete')}</button>
          ) : <span />}
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn primary">{t('common.save')}</button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

export function AccountsPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [sheet, setSheet] = useState<{ account?: Account } | null>(null);
  const accounts = ledger.accounts();
  const txs = ledger.transactions();
  const transfers = ledger.transfers();
  return (
    <div className="card" id="accounts">
      <h2>{t('ac.title')}</h2>
      <p className="muted small">{t('ac.help')}</p>
      <ul className="list">
        {accounts.map((a) => (
          <li key={a.id}>
            <span className="grow">{a.name}</span>
            <strong className="num">{money(ledger, accountBalance(a, txs, transfers, todayISO()))}</strong>
            <button className="btn sm" onClick={() => setSheet({ account: a })}>{t('common.edit')}</button>
          </li>
        ))}
      </ul>
      <div className="row wrap">
        <button className="btn primary" onClick={() => setSheet({})}>{t('ac.add')}</button>
      </div>
      {accounts.length > 0 && <p className="muted small">{t('tr.moved')}</p>}
      {sheet && <AccountSheet ledger={ledger} account={sheet.account} onClose={() => setSheet(null)} />}
    </div>
  );
}
