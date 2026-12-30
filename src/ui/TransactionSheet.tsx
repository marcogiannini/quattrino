import { useMemo, useRef, useState, type FormEvent } from 'react';
import { DEFAULT_CATEGORIES } from '../core/defaults';
import { addDays } from '../core/recurring';
import { todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { centsToInput, parseAmountToCents } from '../core/money';
import { accountBalance } from '../core/planning';
import { guessCategory } from '../core/categoryGuess';
import { suggestCategory } from '../core/suggest';
import { PAYMENT_METHODS, type PaymentMethod, type Transaction, type Transfer, type TxType } from '../core/types';
import { builtinAliases, categoryName } from '../i18n';
import type { Receipt } from '../scan/parse';
import { scanSupported } from '../scan/scanner';
import { Icon, Sheet, errorText, money, useT } from './common';
import { CategoryPicker, paymentName } from './pickers';
import { PersonPicker, myPerson, personName } from './People';
import { ReceiptField } from './Receipt';
import { ScanField, shopName } from './Scan';
import { AccountSelect } from './screens/Accounts';

/** I metodi che uno scontrino chiama "pagamento elettronico". */
const CARDS: readonly (PaymentMethod | undefined)[] = ['debit', 'credit', 'wallet'];

export function TransactionSheet({
  ledger,
  tx,
  transfer,
  draft,
  copy,
  onDuplicate,
  onClose,
  onDeleted,
  onOpenAccounts,
  direct,
  keepLocal,
}: {
  ledger: Ledger;
  tx?: Transaction;
  /** Trasferimento da modificare. */
  transfer?: Transfer;
  /** Valori proposti per un movimento nuovo (es. la propria quota di un conto diviso). */
  draft?: { amountCents: number; note: string };
  /** Movimento di cui il nuovo è una copia, con la data di oggi. */
  copy?: Transaction;
  onDuplicate?: (tx: Transaction) => void;
  onClose: () => void;
  /** `undo` rimette ciò che è stato eliminato. */
  onDeleted: (undo: () => void) => void;
  onOpenAccounts: () => void;
  /** Sito con accesso: si possono allegare foto. */
  direct: boolean;
  keepLocal: boolean;
}) {
  const t = useT(ledger);
  const src = tx ?? copy;
  const [type, setType] = useState<TxType>(src?.type ?? 'expense');
  const [moving, setMoving] = useState(!!transfer);
  const [amount, setAmount] = useState(src || transfer ? centsToInput((src ?? transfer)!.amountCents) : draft ? centsToInput(draft.amountCents) : '');
  const [date, setDate] = useState((tx ?? transfer)?.date ?? todayISO());
  const [note, setNote] = useState((src ?? transfer)?.note ?? draft?.note ?? '');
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
  // Ciò che si è ricavato dallo scontrino, per dire che cosa controllare.
  const [scanned, setScanned] = useState<Receipt | null>(null);
  const suggested = useMemo(() => {
    if (picked) return undefined;
    const ids = new Set(options.map((c) => c.id));
    const known = suggestCategory(note, type, ledger.transactions(), ids);
    if (known || !scanned?.shop || type !== 'expense') return known;
    // Un negozio mai visto: si prova con le parole del nome ("Bar…", "Farmacia…").
    const guess = guessCategory(note, 'expense', options, builtinAliases());
    return guess && ids.has(guess) ? guess : undefined;
  }, [picked, note, type, ledger, options, scanned]);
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

  // Ciò che si scrive a mano mentre la lettura è in corso non viene sostituito.
  const fields = useRef({ amount, date, note, payment });
  fields.current = { amount, date, note, payment };
  const before = useRef(fields.current);
  const applyReceipt = (r: Receipt) => {
    const now = fields.current;
    const old = before.current;
    setScanned(r);
    if (r.total !== null && now.amount === old.amount) setAmount(centsToInput(r.total));
    if (r.date && now.date === old.date) setDate(r.date);
    if (r.shop && now.note === old.note && !now.note.trim()) setNote(shopName(r.shop, ledger.settings.locale));
    if (r.pay && now.payment === old.payment) {
      if (r.pay === 'cash') setPayment('cash');
      // Lo scontrino non dice quale carta: si tiene l'ultima usata.
      else if (!CARDS.includes(now.payment)) setPayment(ledger.transactions().find((x) => CARDS.includes(x.payment))?.payment ?? 'debit');
    }
  };
  // Scontrino e ricevuta del POS dello stesso acquisto: si avvisa, non si blocca.
  const twin = scanned && !moving && type === 'expense' ? ledger.transactions().find((x) => x.type === 'expense' && x.date === date && x.amountCents === parseAmountToCents(amount)) : undefined;

  const accounts = ledger.accounts();
  const [fromId, setFromId] = useState(transfer?.fromId ?? accounts[0]?.id ?? '');
  const [toId, setToId] = useState(transfer?.toId ?? accounts[1]?.id ?? '');
  // Scegliendo due volte lo stesso conto i due si scambiano.
  const pickFrom = (id: string) => {
    if (id === toId) setToId(fromId);
    setFromId(id);
  };
  const pickTo = (id: string) => {
    if (id === fromId) setFromId(toId);
    setToId(id);
  };
  const needAccounts = moving && !transfer && accounts.length < 2;
  const accountOptions = (current: string) => (
    <>
      {!ledger.account(current) && <option value={current}>—</option>}
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(ledger, accountBalance(a, ledger.transactions(), ledger.transfers(), todayISO()))}</option>)}
    </>
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (needAccounts) return;
    const cents = parseAmountToCents(amount);
    if (cents === null) return setError(t('sheet.amountInvalid'));
    try {
      if (moving) {
        ledger.saveTransfer({ ...(transfer ? { id: transfer.id } : {}), fromId, toId, amountCents: cents, date, note });
        return onClose();
      }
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
    <Sheet title={transfer ? t('tr.edit') : tx ? t('sheet.edit') : t('sheet.new')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {tx?.recurringId && <p className="muted small withicon"><Icon name="refresh-cw" size={14} /> {t('sheet.fromRecurring')}</p>}
        {!transfer && (
          <div className="seg kinds" role="group" aria-label={t('sheet.kind')}>
            {(['expense', 'income'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={!moving && type === k} onClick={() => { setMoving(false); setType(k); setError(''); }}>{t(k === 'expense' ? 'common.expenseSingle' : 'common.incomeSingle')}</button>
            ))}
            {!src && !draft && <button type="button" aria-pressed={moving} onClick={() => { setMoving(true); setError(''); }}>{t('tr.name')}</button>}
          </div>
        )}
        {needAccounts ? (
          <div className="field">
            <p>{t('tr.need')}</p>
            <button type="button" className="btn primary" onClick={onOpenAccounts}>{t('tr.create')}</button>
          </div>
        ) : (
        <>
        {!src && !draft && !moving && type === 'expense' && scanSupported() && (
          <ScanField
            ledger={ledger}
            keepLocal={keepLocal}
            onStart={() => {
              before.current = fields.current;
              setScanned(null);
            }}
            onPhoto={direct ? setReceiptId : undefined}
            onBusy={setUploading}
            onResult={applyReceipt}
          />
        )}
        {scanned && type === 'expense' && !moving && (
          <div className="field scanned" role="status">
            <p className={scanned.sure ? '' : 'error'}>{t(scanned.refused ? 'sc.refused' : scanned.total === null ? 'sc.noTotal' : scanned.sure ? 'sc.done' : 'sc.check')}</p>
            {!scanned.date && <p className="muted small">{t('sc.noDate')}</p>}
            {!scanned.sure && scanned.candidates.length > 1 && (
              <>
                <p className="muted small">{t('sc.pick')}</p>
                <div className="chips">
                  {scanned.candidates.map((c) => (
                    <button key={c} type="button" className="chip" aria-pressed={parseAmountToCents(amount) === c} onClick={() => setAmount(centsToInput(c))}>{money(ledger, c)}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <label className="amount">
          {t('sheet.amount', { currency: ledger.settings.currency })}
          <input inputMode="decimal" autoFocus placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={error ? true : undefined} />
        </label>
        <span className="field-label">{t('sheet.date')}</span>
        <div className="row daterow">
          <input type="date" aria-label={t('sheet.date')} value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="chip" aria-pressed={date === todayISO()} onClick={() => setDate(todayISO())}>{t('sheet.today')}</button>
          <button type="button" className="chip" aria-pressed={date === addDays(todayISO(), -1)} onClick={() => setDate(addDays(todayISO(), -1))}>{t('sheet.yesterday')}</button>
        </div>
        {moving ? (
          <div>
            <label>{t('ac.from')}<select value={fromId} onChange={(e) => pickFrom(e.target.value)}>{accountOptions(fromId)}</select></label>
            <label>{t('ac.to')}<select value={toId} onChange={(e) => pickTo(e.target.value)}>{accountOptions(toId)}</select></label>
          </div>
        ) : (
        <>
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
        </>
        )}
        <label>
          {t('sheet.note')}
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {moving && <p className="muted small">{t('tr.help')}</p>}
        {!moving && suggested && <p className="muted small" role="status">{t('sheet.suggested', { name: nameOf(suggested) })}</p>}
        {!moving && direct && <ReceiptField ledger={ledger} id={receiptId} keepLocal={keepLocal} onChange={setReceiptId} onBusy={setUploading} />}
        {tx && onDuplicate && <button type="button" className="btn" onClick={() => onDuplicate(tx)}>{t('sheet.duplicate')}</button>}
        </>
        )}
        {twin && <p className="error" role="status">{t('sc.twice', { amount: money(ledger, twin.amountCents), name: twin.note || nameOf(twin.categoryId) })}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          {tx || transfer ? (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (transfer) {
                  ledger.deleteTransfer(transfer.id);
                  onDeleted(() => ledger.restoreTransfer(transfer.id));
                } else if (tx) {
                  ledger.deleteTransaction(tx.id);
                  onDeleted(() => ledger.restoreTransaction(tx.id));
                }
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
            <button type="submit" className="btn primary" disabled={uploading || needAccounts}>{t('common.save')}</button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}
