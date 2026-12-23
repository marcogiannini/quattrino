import { useMemo, useState, type FormEvent } from 'react';
import { DEFAULT_CATEGORIES } from '../core/defaults';
import { addDays } from '../core/recurring';
import { todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { centsToInput, parseAmountToCents } from '../core/money';
import type { PaymentMethod, Transaction, TxType } from '../core/types';
import { Icon, Sheet, errorText, useT } from './common';
import { CategoryPicker, PaymentPicker } from './pickers';
import { ReceiptField } from './Receipt';
import { AccountSelect } from './screens/Accounts';

export function TransactionSheet({
  ledger,
  tx,
  onClose,
  onDeleted,
  direct,
  keepLocal,
}: {
  ledger: Ledger;
  tx?: Transaction;
  onClose: () => void;
  onDeleted: (id: string) => void;
  /** Sito con accesso: si possono allegare foto. */
  direct: boolean;
  keepLocal: boolean;
}) {
  const t = useT(ledger);
  const [type, setType] = useState<TxType>(tx?.type ?? 'expense');
  const [amount, setAmount] = useState(tx ? centsToInput(tx.amountCents) : '');
  const [date, setDate] = useState(tx?.date ?? todayISO());
  const [note, setNote] = useState(tx?.note ?? '');
  // Per un movimento nuovo si propone l'ultimo metodo usato: di solito si paga sempre allo stesso modo.
  const [payment, setPayment] = useState<PaymentMethod | undefined>(tx ? tx.payment : ledger.transactions()[0]?.payment);
  const [error, setError] = useState('');
  // Come per il metodo di pagamento, si ripropone l'ultimo conto usato.
  const [accountId, setAccountId] = useState(() => {
    const last = tx ? tx.accountId : ledger.transactions().find((x) => x.accountId)?.accountId;
    return last && ledger.account(last) ? last : '';
  });
  const [receiptId, setReceiptId] = useState(tx?.receiptId);
  const [uploading, setUploading] = useState(false);

  const options = useMemo(() => {
    // Le più usate per prime (poi l'ordine predefinito, poi quelle create dall'utente): la scelta più frequente è già a portata di dito.
    const used = new Map<string, number>();
    for (const x of ledger.transactions()) if (x.type === type) used.set(x.categoryId, (used.get(x.categoryId) ?? 0) + 1);
    const order = new Map(DEFAULT_CATEGORIES.map((c, i) => [c.id, i]));
    const rank = (id: string) => order.get(id) ?? DEFAULT_CATEGORIES.length;
    const list = ledger
      .categories({ includeArchived: false })
      .filter((c) => c.kind === 'both' || c.kind === type)
      .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
    const current = tx && tx.type === type ? ledger.category(tx.categoryId) : undefined;
    return current && !list.some((c) => c.id === current.id) ? [current, ...list] : list;
  }, [ledger, type, tx]);
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? options[0]?.id ?? '');
  const effectiveCategory = options.some((c) => c.id === categoryId) ? categoryId : (options[0]?.id ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(amount);
    if (cents === null) return setError(t('sheet.amountInvalid'));
    try {
      const data = { type, amountCents: cents, categoryId: effectiveCategory, date, note, payment, accountId: accountId || undefined, receiptId };
      if (tx) ledger.updateTransaction(tx.id, data);
      else ledger.addTransaction(data);
      onClose();
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };

  return (
    <Sheet title={tx ? t('sheet.edit') : t('sheet.new')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {tx?.recurringId && <p className="muted small withicon"><Icon name="refresh-cw" size={14} /> {t('sheet.fromRecurring')}</p>}
        <div className="seg" role="group" aria-label={t('sheet.kind')}>
          <button type="button" aria-pressed={type === 'expense'} onClick={() => setType('expense')}>{t('common.expenseSingle')}</button>
          <button type="button" aria-pressed={type === 'income'} onClick={() => setType('income')}>{t('common.incomeSingle')}</button>
        </div>
        <label className="amount">
          {t('sheet.amount', { currency: ledger.settings.currency })}
          <input inputMode="decimal" autoFocus placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={error ? true : undefined} />
        </label>
        <CategoryPicker options={options} value={effectiveCategory} onChange={setCategoryId} t={t} label={t('sheet.category')} />
        <PaymentPicker value={payment} onChange={setPayment} t={t} />
        <AccountSelect ledger={ledger} value={accountId} onChange={setAccountId} />
        <div className="field">
          <label htmlFor="tx-date" className="field-label">{t('sheet.date')}</label>
          <div className="row">
            <input id="tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <button type="button" className="chip" aria-pressed={date === todayISO()} onClick={() => setDate(todayISO())}>{t('sheet.today')}</button>
            <button type="button" className="chip" aria-pressed={date === addDays(todayISO(), -1)} onClick={() => setDate(addDays(todayISO(), -1))}>{t('sheet.yesterday')}</button>
          </div>
        </div>
        <label>
          {t('sheet.note')}
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {direct && <ReceiptField ledger={ledger} id={receiptId} keepLocal={keepLocal} onChange={setReceiptId} onBusy={setUploading} />}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          {tx ? (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                ledger.deleteTransaction(tx.id);
                onDeleted(tx.id);
                onClose();
              }}
            >
              {t('common.delete')}
            </button>
          ) : (
            <span />
          )}
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn primary" disabled={uploading}>{t('common.save')}</button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}
