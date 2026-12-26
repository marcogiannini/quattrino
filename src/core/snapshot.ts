import { isValidISODate } from './dates';
import { parseHlc } from './hlc';
import { MAX_CENTS } from './money';
import {
  SCHEMA_VERSION,
  TABLES,
  type Account,
  type Goal,
  type Person,
  type Transfer,
  type Budget,
  type Category,
  type CategoryKind,
  type Frequency,
  isPaymentMethod,
  type Hlc,
  type PaymentMethod,
  type RecurringRule,
  type Settings,
  type Snapshot,
  type Transaction,
  type TxType,
} from './types';

/**
 * Validazione rigorosa di uno snapshot proveniente dall'esterno (file remoto, backup).
 * Anche dopo la decifratura i dati sono trattati come non fidati: si ricostruiscono
 * i record campo per campo, scartando proprietà sconosciute.
 */

export class SnapshotError extends Error {
  constructor(
    readonly code: 'corrupt' | 'newer-schema',
    message: string,
  ) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_RECORDS_PER_TABLE = 200_000;

const bad = (msg: string): never => {
  throw new SnapshotError('corrupt', msg);
};
const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, what: string, max = 200): string =>
  typeof x === 'string' && x.length <= max ? x : bad(`Campo non valido: ${what}`);
const hlc = (x: unknown, what: string): Hlc =>
  typeof x === 'string' && parseHlc(x) !== null ? x : bad(`Timestamp non valido: ${what}`);
const cents = (x: unknown, what: string): number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x <= MAX_CENTS ? x : bad(`Importo non valido: ${what}`);

function table<T>(raw: unknown, name: string, build: (id: string, r: Record<string, unknown>) => T): Record<string, T> {
  if (!isObj(raw)) return bad(`Tabella non valida: ${name}`);
  const keys = Object.keys(raw);
  if (keys.length > MAX_RECORDS_PER_TABLE) bad(`Troppi record: ${name}`);
  const out: Record<string, T> = {};
  for (const id of keys) {
    if (FORBIDDEN_KEYS.has(id) || !ID_RE.test(id)) bad(`Identificativo non valido in ${name}`);
    const r = raw[id];
    if (!isObj(r)) return bad(`Record non valido in ${name}`);
    if (r.id !== id) bad(`Identificativo incoerente in ${name}`);
    out[id] = build(id, r);
  }
  return out;
}

const tomb = (r: Record<string, unknown>): { deleted?: true } => {
  if (r.deleted === undefined) return {};
  return r.deleted === true ? { deleted: true } : bad('Campo "deleted" non valido');
};

const pay = (r: Record<string, unknown>): { payment?: PaymentMethod } => {
  if (r.payment === undefined) return {};
  return isPaymentMethod(r.payment) ? { payment: r.payment } : bad('Metodo di pagamento non valido');
};

const ref = <K extends string>(r: Record<string, unknown>, k: K): { [P in K]?: string } => {
  const v = r[k];
  if (v === undefined) return {};
  return (typeof v === 'string' && ID_RE.test(v) ? { [k]: v } : bad(`Riferimento non valido: ${k}`)) as { [P in K]?: string };
};
const signed = (x: unknown, what: string): number =>
  typeof x === 'number' && Number.isSafeInteger(x) && Math.abs(x) <= MAX_CENTS ? x : bad(`Importo non valido: ${what}`);
const day = (x: unknown, what: string): string => {
  const d = str(x, what, 10);
  return isValidISODate(d) ? d : bad(`Data non valida: ${what}`);
};

export function parseSnapshot(x: unknown): Snapshot {
  if (!isObj(x)) return bad('Snapshot non valido');
  // Sono accettati anche gli schemi 1 (senza ricorrenze), 2 (senza metodi di pagamento), 3 (senza conti) e 4 (senza persone).
  if (x.schema !== SCHEMA_VERSION && x.schema !== 1 && x.schema !== 2 && x.schema !== 3 && x.schema !== 4) {
    if (typeof x.schema === 'number' && x.schema > SCHEMA_VERSION) {
      throw new SnapshotError('newer-schema', 'I dati provengono da una versione più recente dell’app.');
    }
    return bad('Versione dello schema non riconosciuta');
  }

  const transactions = table<Transaction>(x.transactions, 'transactions', (id, r) => {
    if (r.type !== 'income' && r.type !== 'expense') bad('Tipo di movimento non valido');
    const date = str(r.date, 'date', 10);
    if (!isValidISODate(date)) bad('Data non valida');
    return {
      id,
      type: r.type as TxType,
      amountCents: cents(r.amountCents, 'amountCents'),
      categoryId: str(r.categoryId, 'categoryId', 100),
      date,
      note: str(r.note ?? '', 'note', 500),
      createdAt: hlc(r.createdAt, 'createdAt'),
      updatedAt: hlc(r.updatedAt, 'updatedAt'),
      ...(r.recurringId === undefined ? {} : { recurringId: str(r.recurringId, 'recurringId', 100) }),
      ...pay(r),
      ...ref(r, 'accountId'),
      ...ref(r, 'receiptId'),
      ...ref(r, 'personId'),
      ...tomb(r),
    };
  });

  const categories = table<Category>(x.categories, 'categories', (id, r) => {
    if (r.kind !== 'income' && r.kind !== 'expense' && r.kind !== 'both') bad('Tipo di categoria non valido');
    const color = str(r.color, 'color', 7);
    if (!COLOR_RE.test(color)) bad('Colore non valido');
    if (typeof r.builtin !== 'boolean' || typeof r.archived !== 'boolean') bad('Flag di categoria non validi');
    return {
      id,
      name: str(r.name, 'name', 60),
      kind: r.kind as CategoryKind,
      icon: str(r.icon, 'icon', 16),
      color,
      builtin: r.builtin as boolean,
      archived: r.archived as boolean,
      updatedAt: hlc(r.updatedAt, 'updatedAt'),
      ...tomb(r),
    };
  });

  const budgets = table<Budget>(x.budgets, 'budgets', (id, r) => {
    if (r.categoryId !== null && typeof r.categoryId !== 'string') bad('Categoria del budget non valida');
    return {
      id,
      categoryId: r.categoryId === null ? null : str(r.categoryId, 'categoryId', 100),
      amountCents: cents(r.amountCents, 'amountCents'),
      updatedAt: hlc(r.updatedAt, 'updatedAt'),
      ...tomb(r),
    };
  });

  const recurring =
    x.recurring === undefined && x.schema === 1
      ? {}
      : table<RecurringRule>(x.recurring, 'recurring', (id, r) => {
          if (r.type !== 'income' && r.type !== 'expense') bad('Tipo di ricorrenza non valido');
          if (r.frequency !== 'weekly' && r.frequency !== 'monthly' && r.frequency !== 'yearly') bad('Frequenza non valida');
          const startDate = str(r.startDate, 'startDate', 10);
          if (!isValidISODate(startDate)) bad('Data di inizio non valida');
          let endDate: string | null = null;
          if (r.endDate !== null && r.endDate !== undefined) {
            endDate = str(r.endDate, 'endDate', 10);
            if (!isValidISODate(endDate)) bad('Data di fine non valida');
          }
          return {
            id,
            type: r.type as TxType,
            amountCents: cents(r.amountCents, 'amountCents'),
            categoryId: str(r.categoryId, 'categoryId', 100),
            note: str(r.note ?? '', 'note', 500),
            frequency: r.frequency as Frequency,
            startDate,
            endDate,
            updatedAt: hlc(r.updatedAt, 'updatedAt'),
            ...pay(r),
            ...ref(r, 'accountId'),
            ...ref(r, 'personId'),
            ...tomb(r),
          };
        });

  const newer = x.schema >= 4;
  const accounts = !newer && x.accounts === undefined ? {} : table<Account>(x.accounts, 'accounts', (id, r) => ({
    id,
    name: str(r.name, 'name', 60),
    openingCents: signed(r.openingCents, 'openingCents'),
    since: day(r.since, 'since'),
    updatedAt: hlc(r.updatedAt, 'updatedAt'),
    ...tomb(r),
  }));
  const transfers = !newer && x.transfers === undefined ? {} : table<Transfer>(x.transfers, 'transfers', (id, r) => ({
    id,
    fromId: str(r.fromId, 'fromId', 100),
    toId: str(r.toId, 'toId', 100),
    amountCents: cents(r.amountCents, 'amountCents'),
    date: day(r.date, 'date'),
    note: str(r.note ?? '', 'note', 500),
    updatedAt: hlc(r.updatedAt, 'updatedAt'),
    ...tomb(r),
  }));
  const goals = !newer && x.goals === undefined ? {} : table<Goal>(x.goals, 'goals', (id, r) => {
    const saved = signed(r.savedCents, 'savedCents');
    if (saved < 0) bad('Importo accantonato non valido');
    return {
      id,
      name: str(r.name, 'name', 60),
      targetCents: cents(r.targetCents, 'targetCents'),
      savedCents: saved,
      dueDate: r.dueDate === null || r.dueDate === undefined ? null : day(r.dueDate, 'dueDate'),
      updatedAt: hlc(r.updatedAt, 'updatedAt'),
      ...tomb(r),
    };
  });

  const people = x.schema < 5 && x.people === undefined ? {} : table<Person>(x.people, 'people', (id, r) => {
    const color = str(r.color, 'color', 7);
    if (!COLOR_RE.test(color)) bad('Colore non valido');
    return { id, name: str(r.name, 'name', 60), color, updatedAt: hlc(r.updatedAt, 'updatedAt'), ...tomb(r) };
  });

  const s = x.settings;
  if (!isObj(s)) return bad('Impostazioni non valide');
  const currency = str(s.currency, 'currency', 3);
  if (!/^[A-Z]{3}$/.test(currency)) bad('Valuta non valida');
  const locale = str(s.locale, 'locale', 35);
  try {
    new Intl.Locale(locale);
  } catch {
    bad('Lingua non valida');
  }
  const settings: Settings = { currency, locale, updatedAt: hlc(s.updatedAt, 'settings.updatedAt') };

  return { schema: SCHEMA_VERSION, transactions, categories, budgets, recurring, accounts, transfers, goals, people, settings };
}

/**
 * Ciò che esce dal dispositivo (sincronizzazione e backup). Finché nessuno usa le persone resta lo schema 4,
 * così i dispositivi non ancora aggiornati continuano a leggerlo.
 */
export function outgoingSnapshot(s: Snapshot): Snapshot | (Omit<Snapshot, 'schema' | 'people'> & { schema: 4 }) {
  const used =
    Object.keys(s.people).length > 0 ||
    Object.values(s.transactions).some((x) => x.personId) ||
    Object.values(s.recurring).some((x) => x.personId);
  if (used) return s;
  const { people: _none, ...rest } = s;
  void _none;
  return { ...rest, schema: 4 };
}

/** Timestamp massimo presente nello snapshot (per far avanzare l'orologio locale). */
export function maxSnapshotHlc(s: Snapshot): Hlc {
  let best = s.settings.updatedAt;
  for (const name of TABLES) {
    const t: Record<string, { updatedAt: Hlc }> = s[name];
    for (const r of Object.values(t)) if (r.updatedAt > best) best = r.updatedAt;
  }
  return best;
}
