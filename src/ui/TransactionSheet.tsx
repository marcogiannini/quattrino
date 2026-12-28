import { useMemo, useState, type FormEvent } from 'react';
import { DEFAULT_CATEGORIES } from '../core/defaults';
import { addDays } from '../core/recurring';
import { todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { centsToInput, parseAmountToCents } from '../core/money';
import { suggestCategory } from '../core/suggest';
import { PAYMENT_METHODS, type PaymentMethod, type Transaction, type TxType } from '../core/types';
import { categoryName } from '../i18n';
import { Icon, Sheet, errorText, useT } from './common';
import { CategoryPicker, paymentName } from './pickers';
import { PersonPicker, myPerson, personName } from './People';
import { ReceiptField } from './Receipt';
import { AccountSelect } from './screens/Accounts';

export function TransactionSheet({
  ledger,
  tx,
  draft,
  copy,
  onDuplicate,
  onClose,
  onDeleted,
  direct,
  keepLocal,
}: {
  ledger: Ledger;
  tx?: Transaction;
  /** Valori proposti per un movimento nuovo (es. la propria quota di un conto diviso). */
  draft?: { amountCents: number; note: string };
  /** Movimento di cui il nuovo è una copia, con la data di oggi. */
  copy?: Transaction;
  onDuplicate?: (tx: Transaction) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
  /** Sito con accesso: si possono allegare foto. */
  direct: boolean;
  keepLocal: boolean;
}) {
  const t = useT(ledger);
  const src = tx ?? copy;
  const [type, setType] = useState<TxType>(src?.type ?? 'expense');
  const [amount, setAmount] = useState(src ? centsToInput(src.amountCents) : draft ? centsToInput(draft.amountCents) : '');
  const [date, setDate] = useState(tx?.date ?? todayISO());
  const [note, setNote] = useState(src?.note ?? draft?.note ?? '');
  // Per un movimento nuovo si propone l'ultimo metodo usato: di solito si paga sempre allo stesso modo.
  const [payment, setPayment] = useState<PaymentMethod | undefined>(src ? src.payment : ledger.transactions()[0]?.payment);
  const [error, setError] = useState('');
  // Come per il metodo di pagamento, si ripropone l'ultimo conto usato.
  const [accountId, setAccountId] = useState(() => {
    const last = src ? src.accountId : ledger.transactions().find((x) => x.accountId)?.accountId;
    return last && ledger.account(last) ? last : '';
  });
  // Un movimento nuovo è di chi usa questo dispositivo.
  const [personId, setPersonId] = useState(() => (src ? (personName(ledger, t, src.personId) ? src.personId! : '') : myPerson(ledger)));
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
    const current = src && src.type === type ? ledger.category(src.categoryId) : undefined;
    return current && !list.some((c) => c.id === current.id) ? [current, ...list] : list;
  }, [ledger, type, src]);
  const [categoryId, setCategoryId] = useState(src?.categoryId ?? options[0]?.id ?? '');
  // Per un movimento nuovo la nota suggerisce la categoria, finché non se ne sceglie una a mano.
  const [picked, setPicked] = useState(!!src);
  const suggested = useMemo(
    () => (picked ? undefined : suggestCategory(note, type, ledger.transactions(), new Set(options.map((c) => c.id)))),
    [picked, note, type, ledger, options],
  );
  const effectiveCategory = suggested ?? (options.some((c) => c.id === categoryId) ? categoryId : (options[0]?.id ?? ''));
  const nameOf = (id: string) => {
    const c = ledger.category(id);
    return c ? categoryName(t, c) : '';
  };

  // Spesa divisa: ogni parte ha categoria e importo; ciò che avanza va alla categoria scelta sopra.
  const [parts, setParts] = useState<{ categoryId: string; amount: string }[]>([]);
  const setPart = (i: number, patch: Partial<{ categoryId: string; amount: string }>) => setParts((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const otherCategory = () => options.find((c) => c.id !== effectiveCategory && !parts.some((p) => p.categoryId === c.id))?.id ?? effectiveCategory;
  const total = parseAmountToCents(amount) ?? 0;
  const rest = total - parts.reduce((sum, p) => sum + (parseAmountToCents(p.amount) ?? 0), 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(amount);
    if (cents === null) return setError(t('sheet.amountInvalid'));
    try {
      const data = { type, amountCents: cents, categoryId: effectiveCategory, date, note, payment, accountId: accountId || undefined, receiptId, personId: personId || undefined };
      if (tx) ledger.updateTransaction(tx.id, data);
      else if (parts.length) {
        const split = parts.map((p) => ({ ...data, receiptId: undefined, categoryId: p.categoryId, amountCents: parseAmountToCents(p.amount) ?? 0 }));
        if (split.some((p) => p.amountCents <= 0) || rest <= 0) return setError(t('sheet.splitInvalid'));
        ledger.addTransactions([{ ...data, amountCents: rest }, ...split]);
      } else ledger.addTransaction(data);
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
        <div className="row daterow">
          <input type="date" aria-label={t('sheet.date')} value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="chip" aria-pressed={date === todayISO()} onClick={() => setDate(todayISO())}>{t('sheet.today')}</button>
          <button type="button" className="chip" aria-pressed={date === addDays(todayISO(), -1)} onClick={() => setDate(addDays(todayISO(), -1))}>{t('sheet.yesterday')}</button>
        </div>
        <CategoryPicker
          options={options}
          value={effectiveCategory}
          onChange={(id) => {
            setPicked(true);
            setCategoryId(id);
          }}
          t={t}
          label={t('sheet.category')}
        />
        {!tx && (
          <div className="field">
            {parts.map((p, i) => (
              <div className="row splitpart" key={i}>
                <select aria-label={t('sheet.splitCategory', { n: i + 2 })} value={p.categoryId} onChange={(e) => setPart(i, { categoryId: e.target.value })}>
                  {options.map((c) => (
                    <option key={c.id} value={c.id}>{categoryName(t, c)}</option>
                  ))}
                </select>
                <input aria-label={t('sheet.splitAmount', { n: i + 2 })} inputMode="decimal" placeholder="0,00" value={p.amount} onChange={(e) => setPart(i, { amount: e.target.value })} />
                <button type="button" className="iconbtn" aria-label={t('sheet.splitRemove')} onClick={() => setParts((list) => list.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            {parts.length > 0 && rest > 0 && (
              <p className="muted small">{t('sheet.splitRest', { name: nameOf(effectiveCategory), amount: `${centsToInput(rest)} ${ledger.settings.currency}` })}</p>
            )}
            <button type="button" className="chip" onClick={() => setParts((list) => [...list, { categoryId: otherCategory(), amount: '' }])}>
              {t(parts.length ? 'sheet.splitAdd' : 'sheet.split')}
            </button>
          </div>
        )}
        <div className="pair">
          <label>
            {t('sheet.payment')}
            <select value={payment ?? ''} onChange={(e) => setPayment((e.target.value || undefined) as PaymentMethod | undefined)}>
              <option value="">{t('sheet.payNone')}</option>
              {PAYMENT_METHODS.map((p) => <option key={p} value={p}>{paymentName(t, p)}</option>)}
            </select>
          </label>
          <AccountSelect ledger={ledger} value={accountId} onChange={setAccountId} />
        </div>
        <PersonPicker ledger={ledger} type={type} value={personId} onChange={setPersonId} />
        <label>
          {t('sheet.note')}
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {suggested && <p className="muted small" role="status">{t('sheet.suggested', { name: nameOf(suggested) })}</p>}
        {direct && <ReceiptField ledger={ledger} id={receiptId} keepLocal={keepLocal} onChange={setReceiptId} onBusy={setUploading} />}
        {tx && onDuplicate && <button type="button" className="btn" onClick={() => onDuplicate(tx)}>{t('sheet.duplicate')}</button>}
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
