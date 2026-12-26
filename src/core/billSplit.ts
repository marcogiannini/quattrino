/** Divisione di un conto fra più persone. Importi in centesimi interi: la somma delle quote è sempre il totale. */

/** Quote uguali; i centesimi che avanzano vanno alle prime persone della lista. */
export function equalShares(totalCents: number, people: number): number[] {
  const n = Math.max(1, Math.floor(people));
  const base = Math.floor(totalCents / n);
  const extra = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

export const withTip = (cents: number, percent: number): number => cents + Math.round((cents * Math.max(0, percent)) / 100);

export interface GroupExpense {
  /** Indice di chi ha pagato. */
  payer: number;
  amountCents: number;
}

export interface Payment {
  from: number;
  to: number;
  amountCents: number;
}

/**
 * Il totale si divide in parti uguali; chi ha speso meno della sua quota paga chi ha speso di più.
 * Si abbina ogni volta il debito più grande al credito più grande: al massimo un passaggio in meno delle persone.
 */
export function settle(people: number, expenses: readonly GroupExpense[]): { totalCents: number; shares: number[]; payments: Payment[] } {
  const paid = Array<number>(people).fill(0);
  for (const e of expenses) if (e.payer >= 0 && e.payer < people) paid[e.payer]! += e.amountCents;
  const totalCents = paid.reduce((a, b) => a + b, 0);
  const shares = equalShares(totalCents, people);
  const balance = paid.map((p, i) => p - shares[i]!);
  const payments: Payment[] = [];
  for (;;) {
    let from = 0;
    let to = 0;
    balance.forEach((b, i) => {
      if (b < balance[from]!) from = i;
      if (b > balance[to]!) to = i;
    });
    const amountCents = Math.min(-balance[from]!, balance[to]!);
    if (amountCents <= 0) break;
    payments.push({ from, to, amountCents });
    balance[from]! += amountCents;
    balance[to]! -= amountCents;
  }
  return { totalCents, shares, payments };
}
