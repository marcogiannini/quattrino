import { addDays, occurrenceDates, occurrenceId } from './recurring';
import type { Account, Goal, RecurringRule, Transaction, Transfer } from './types';

/** Calcoli su conti, scadenze e obiettivi. Tutti gli input sono già senza record cancellati. */

export function accountBalance(account: Account, txs: readonly Transaction[], transfers: readonly Transfer[], today: string): number {
  const counts = (date: string) => date >= account.since && date <= today;
  let total = account.openingCents;
  for (const t of txs) if (t.accountId === account.id && counts(t.date)) total += t.type === 'income' ? t.amountCents : -t.amountCents;
  for (const x of transfers) {
    if (!counts(x.date)) continue;
    if (x.toId === account.id) total += x.amountCents;
    if (x.fromId === account.id) total -= x.amountCents;
  }
  return total;
}

export interface Upcoming {
  rule: RecurringRule;
  date: string;
}

/** Occorrenze ricorrenti nei prossimi `days` giorni (oggi escluso: quelle di oggi sono già movimenti). */
export function upcoming(rules: readonly RecurringRule[], txs: Record<string, Transaction>, today: string, days = 30): Upcoming[] {
  const until = addDays(today, days);
  const out: Upcoming[] = [];
  for (const rule of rules) {
    for (const date of occurrenceDates(rule, until)) {
      if (date > today && !(occurrenceId(rule.id, date) in txs)) out.push({ rule, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.rule.id.localeCompare(b.rule.id));
}

export interface GoalStatus {
  ratio: number;
  missingCents: number;
  /** Quanto mettere da parte ogni mese per arrivare in tempo (mese corrente compreso). */
  monthlyCents: number | null;
  overdue: boolean;
}

export function goalStatus(goal: Goal, today: string): GoalStatus {
  const missing = Math.max(0, goal.targetCents - goal.savedCents);
  const base = { ratio: goal.savedCents / goal.targetCents, missingCents: missing };
  if (missing === 0 || goal.dueDate === null) return { ...base, monthlyCents: null, overdue: false };
  if (goal.dueDate < today) return { ...base, monthlyCents: null, overdue: true };
  const months = (Number(goal.dueDate.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(goal.dueDate.slice(5, 7)) - Number(today.slice(5, 7)) + 1;
  return { ...base, monthlyCents: Math.ceil(missing / months), overdue: false };
}
