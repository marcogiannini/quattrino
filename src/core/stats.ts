import { addMonths, monthsBetween } from './dates';
import type { Budget, PaymentMethod, Transaction, TxType } from './types';

/** Funzioni pure sulle liste di movimenti ATTIVI (già senza tombstone). */

export interface Totals {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface CategoryTotal {
  categoryId: string;
  totalCents: number;
  count: number;
  /** Quota sul totale del tipo richiesto, 0..1 */
  share: number;
}

export interface MonthPoint extends Totals {
  month: string;
}

const inRange = (t: Transaction, from: string, to: string): boolean => t.date >= from && t.date <= to;

export function totals(txs: readonly Transaction[], from: string, to: string): Totals {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (!inRange(t, from, to)) continue;
    if (t.type === 'income') income += t.amountCents;
    else expense += t.amountCents;
  }
  return { incomeCents: income, expenseCents: expense, netCents: income - expense };
}

export function sumByCategory(
  txs: readonly Transaction[],
  type: TxType,
  from: string,
  to: string,
): CategoryTotal[] {
  const acc = new Map<string, { total: number; count: number }>();
  let grand = 0;
  for (const t of txs) {
    if (t.type !== type || !inRange(t, from, to)) continue;
    const e = acc.get(t.categoryId) ?? { total: 0, count: 0 };
    e.total += t.amountCents;
    e.count += 1;
    acc.set(t.categoryId, e);
    grand += t.amountCents;
  }
  return [...acc.entries()]
    .map(([categoryId, e]) => ({
      categoryId,
      totalCents: e.total,
      count: e.count,
      share: grand === 0 ? 0 : e.total / grand,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId));
}

export interface PaymentTotal {
  /** undefined = movimenti senza metodo indicato */
  payment: PaymentMethod | undefined;
  totalCents: number;
  count: number;
  share: number;
}

/** Totali per metodo di pagamento (movimenti senza metodo raggruppati insieme), dal più alto. */
export function sumByPayment(txs: readonly Transaction[], type: TxType, from: string, to: string): PaymentTotal[] {
  const acc = new Map<PaymentMethod | undefined, { total: number; count: number }>();
  let grand = 0;
  for (const t of txs) {
    if (t.type !== type || !inRange(t, from, to)) continue;
    const e = acc.get(t.payment) ?? { total: 0, count: 0 };
    e.total += t.amountCents;
    e.count += 1;
    acc.set(t.payment, e);
    grand += t.amountCents;
  }
  return [...acc.entries()]
    .map(([payment, e]) => ({ payment, totalCents: e.total, count: e.count, share: grand === 0 ? 0 : e.total / grand }))
    .sort((a, b) => b.totalCents - a.totalCents || String(a.payment).localeCompare(String(b.payment)));
}

export interface PersonTotal {
  /** undefined = movimenti senza persona (o di una persona eliminata) */
  personId: string | undefined;
  totalCents: number;
  share: number;
}

/** Totali per persona, dal più alto. `known` = persone esistenti (le altre contano come "senza persona"). */
export function sumByPerson(txs: readonly Transaction[], known: ReadonlySet<string>, type: TxType, from: string, to: string): PersonTotal[] {
  const acc = new Map<string | undefined, number>();
  let grand = 0;
  for (const t of txs) {
    if (t.type !== type || !inRange(t, from, to)) continue;
    const id = t.personId && known.has(t.personId) ? t.personId : undefined;
    acc.set(id, (acc.get(id) ?? 0) + t.amountCents);
    grand += t.amountCents;
  }
  return [...acc.entries()]
    .map(([personId, totalCents]) => ({ personId, totalCents, share: totalCents / grand }))
    .sort((a, b) => b.totalCents - a.totalCents || String(a.personId).localeCompare(String(b.personId)));
}

/** Serie mensile entrate/uscite; i mesi senza movimenti compaiono a zero. */
export function monthlySeries(txs: readonly Transaction[], fromMonth: string, toMonth: string): MonthPoint[] {
  const map = new Map<string, MonthPoint>(
    monthsBetween(fromMonth, toMonth).map((m) => [m, { month: m, incomeCents: 0, expenseCents: 0, netCents: 0 }]),
  );
  for (const t of txs) {
    const p = map.get(t.date.slice(0, 7));
    if (!p) continue;
    if (t.type === 'income') p.incomeCents += t.amountCents;
    else p.expenseCents += t.amountCents;
    p.netCents = p.incomeCents - p.expenseCents;
  }
  return [...map.values()];
}

export type BudgetState = 'ok' | 'warning' | 'over';

export interface BudgetStatus {
  budget: Budget;
  spentCents: number;
  /** Può essere negativo se il budget è superato. */
  remainingCents: number;
  /** spesa / budget (può superare 1) */
  ratio: number;
  state: BudgetState;
}

/**
 * Stato dei budget mensili. Il budget con categoryId null confronta tutte le uscite del mese.
 * `warning` da `warnAt` (default 80%) fino al 100% compreso; `over` oltre il 100%.
 */
export function budgetStatuses(
  budgets: readonly Budget[],
  txs: readonly Transaction[],
  month: string,
  warnAt = 0.8,
): BudgetStatus[] {
  const spent = new Map<string | null, number>();
  let all = 0;
  for (const t of txs) {
    if (t.type !== 'expense' || t.date.slice(0, 7) !== month) continue;
    spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) + t.amountCents);
    all += t.amountCents;
  }
  return budgets.map((budget) => {
    const spentCents = budget.categoryId === null ? all : (spent.get(budget.categoryId) ?? 0);
    const ratio = spentCents / budget.amountCents;
    const state: BudgetState = ratio > 1 ? 'over' : ratio >= warnAt ? 'warning' : 'ok';
    return { budget, spentCents, remainingCents: budget.amountCents - spentCents, ratio, state };
  });
}

export interface FrequentExpense {
  categoryId: string;
  amountCents: number;
  note: string;
  payment?: PaymentMethod;
  accountId?: string;
  count: number;
}

/** Spese ripetute negli ultimi `days` giorni (almeno tre volte, identiche), dalle più frequenti. */
export function frequentExpenses(txs: readonly Transaction[], today: string, days = 120, minCount = 3): FrequentExpense[] {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const acc = new Map<string, FrequentExpense>();
  for (const t of txs) {
    // Le ricorrenze si creano da sole: non vanno riproposte a mano.
    if (t.type !== 'expense' || t.recurringId || !inRange(t, since, today)) continue;
    const key = JSON.stringify([t.categoryId, t.amountCents, t.note, t.payment ?? null, t.accountId ?? null]);
    const e = acc.get(key) ?? { categoryId: t.categoryId, amountCents: t.amountCents, note: t.note, ...(t.payment ? { payment: t.payment } : {}), ...(t.accountId ? { accountId: t.accountId } : {}), count: 0 };
    e.count += 1;
    acc.set(key, e);
  }
  return [...acc.values()].filter((e) => e.count >= minCount).sort((a, b) => b.count - a.count || b.amountCents - a.amountCents);
}

export interface CategoryChange {
  categoryId: string;
  currentCents: number;
  previousCents: number;
  deltaCents: number;
}

/** Confronto per categoria tra due periodi, dalla variazione più grande. */
export function compareByCategory(
  txs: readonly Transaction[],
  type: TxType,
  current: { from: string; to: string },
  previous: { from: string; to: string },
): CategoryChange[] {
  const now = new Map(sumByCategory(txs, type, current.from, current.to).map((r) => [r.categoryId, r.totalCents]));
  const before = new Map(sumByCategory(txs, type, previous.from, previous.to).map((r) => [r.categoryId, r.totalCents]));
  return [...new Set([...now.keys(), ...before.keys()])]
    .map((categoryId) => {
      const currentCents = now.get(categoryId) ?? 0;
      const previousCents = before.get(categoryId) ?? 0;
      return { categoryId, currentCents, previousCents, deltaCents: currentCents - previousCents };
    })
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents) || a.categoryId.localeCompare(b.categoryId));
}

/**
 * Spesa media degli ultimi tre mesi interi (o di quelli con dati, se sono meno), arrotondata all'unità superiore.
 * `categoryId` null = tutte le uscite. null se non c'è niente da proporre.
 */
export function averageSpend(txs: readonly Transaction[], categoryId: string | null, today: string): number | null {
  if (txs.length === 0) return null;
  const first = txs.reduce((min, t) => (t.date < min ? t.date : min), '9999').slice(0, 7);
  const current = today.slice(0, 7);
  const months = monthsBetween(addMonths(current, -3), addMonths(current, -1)).filter((m) => m >= first);
  let sum = 0;
  for (const t of txs) if (t.type === 'expense' && (categoryId === null || t.categoryId === categoryId) && months.includes(t.date.slice(0, 7))) sum += t.amountCents;
  return sum === 0 ? null : Math.ceil(sum / months.length / 100) * 100;
}
