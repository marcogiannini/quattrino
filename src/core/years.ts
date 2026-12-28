import { sumByCategory, totals, type Totals } from './stats';
import type { Transaction, TxType } from './types';

/** Statistiche per anno e confronto tra anni. Funzioni pure sui movimenti attivi. */

export const MIN_YEARS = 2;
export const MAX_YEARS = 4;

const pad = (n: number): string => String(n).padStart(2, '0');

export interface History {
  /** Anni con almeno un movimento, dal più vecchio. */
  years: number[];
  /** Primo mese con dati del primo anno (1-12): se non è gennaio, quell'anno è incompleto. */
  firstMonth: number;
}

export function history(txs: readonly Transaction[]): History {
  const years = new Set<number>();
  let first = '9999-12';
  for (const t of txs) {
    years.add(Number(t.date.slice(0, 4)));
    if (t.date < first) first = t.date.slice(0, 7);
  }
  return { years: [...years].sort((a, b) => a - b), firstMonth: Number(first.slice(5, 7)) };
}

/** Il primo anno di dati, se non comincia da gennaio. */
const partialYear = (h: History): number | null => (h.years.length > 0 && h.firstMonth > 1 ? h.years[0]! : null);

export interface YearRow extends Totals {
  year: number;
  /** Primo mese con dati, se l'anno è incompleto. */
  fromMonth: number | null;
  /** Variazione delle uscite sull'anno prima (0,1 = +10%); null se il confronto non ha senso. */
  change: number | null;
  /** Il confronto si ferma a oggi per entrambi gli anni. */
  samePeriod: boolean;
  /** L'anno prima c'è, ma è incompleto. */
  previousPartial: boolean;
}

export function yearRows(txs: readonly Transaction[], h: History, today: string): YearRow[] {
  const partial = partialYear(h);
  const current = Number(today.slice(0, 4));
  const spent = (year: number, end: string) => totals(txs, `${year}-01-01`, `${year}-${end}`).expenseCents;
  return h.years.map((year) => {
    const samePeriod = year === current;
    const end = samePeriod ? today.slice(5) : '12-31';
    const previousPartial = partial === year - 1;
    const before = h.years.includes(year - 1) && !previousPartial && year <= current ? spent(year - 1, end) : 0;
    return {
      year,
      ...totals(txs, `${year}-01-01`, `${year}-12-31`),
      fromMonth: partial === year ? h.firstMonth : null,
      change: before > 0 ? spent(year, end) / before - 1 : null,
      samePeriod,
      previousPartial,
    };
  });
}

/** Gli anni proposti all'inizio: gli ultimi due già cominciati. */
export function defaultYears(h: History, today: string): number[] {
  const started = h.years.filter((y) => y <= Number(today.slice(0, 4)));
  return (started.length >= MIN_YEARS ? started : h.years).slice(-MIN_YEARS).reverse();
}

/** Tratto dell'anno (MM-GG) che tutti gli anni messi a confronto hanno per intero. */
export interface Span {
  from: string;
  to: string;
}

export const WHOLE_YEAR: Span = { from: '01-01', to: '12-31' };

/**
 * Lo stesso periodo per gli anni scelti (dal più recente): fino a oggi se c'è l'anno in corso, e dal primo mese
 * con dati se uno dei due anni di cui si calcola la differenza è incompleto. null se bastano gli anni interi.
 */
export function commonSpan(h: History, years: readonly number[], today: string): Span | null {
  const partial = partialYear(h);
  const from = partial !== null && years.slice(0, 2).includes(partial) ? `${pad(h.firstMonth)}-01` : WHOLE_YEAR.from;
  const to = years.includes(Number(today.slice(0, 4))) ? today.slice(5) : WHOLE_YEAR.to;
  if (from > to || (from === WHOLE_YEAR.from && to === WHOLE_YEAR.to)) return null;
  return { from, to };
}

export interface YearsCategory {
  categoryId: string;
  /** Un importo per anno, nell'ordine degli anni scelti. */
  cents: number[];
}

export interface YearsComparison {
  /** Totale di ogni anno scelto. */
  totals: number[];
  /** Per ogni anno, i 12 mesi; null dove non ci sono dati da mostrare. */
  months: (number | null)[][];
  /** Tutte le categorie del periodo, dalla variazione più grande tra i due anni più recenti. */
  categories: YearsCategory[];
}

/** Confronta gli anni scelti (dal più recente). `categoryId` limita totali e mesi a una categoria. */
export function compareYears(
  txs: readonly Transaction[],
  h: History,
  years: readonly number[],
  type: TxType,
  categoryId: string | null,
  span: Span,
  today: string,
): YearsComparison {
  const partial = partialYear(h);
  const months = years.map((year) => {
    const sums = new Array<number>(12).fill(0);
    for (const t of txs) {
      if (t.type !== type || (categoryId !== null && t.categoryId !== categoryId)) continue;
      if (t.date < `${year}-${span.from}` || t.date > `${year}-${span.to}`) continue;
      sums[Number(t.date.slice(5, 7)) - 1]! += t.amountCents;
    }
    return sums;
  });
  const cats = new Map<string, number[]>();
  years.forEach((year, i) => {
    for (const r of sumByCategory(txs, type, `${year}-${span.from}`, `${year}-${span.to}`)) {
      const cents = cats.get(r.categoryId) ?? years.map(() => 0);
      cents[i] = r.totalCents;
      cats.set(r.categoryId, cents);
    }
  });
  const delta = (c: number[]) => Math.abs(c[0]! - (c[1] ?? 0));
  return {
    totals: months.map((m) => m.reduce((a, b) => a + b, 0)),
    months: months.map((sums, i) =>
      sums.map((v, m) => {
        const month = pad(m + 1);
        const outside = month < span.from.slice(0, 2) || month > span.to.slice(0, 2);
        const before = years[i] === partial && m + 1 < h.firstMonth;
        const future = v === 0 && `${years[i]}-${month}` > today.slice(0, 7);
        return outside || before || future ? null : v;
      }),
    ),
    categories: [...cats.entries()]
      .map(([id, cents]) => ({ categoryId: id, cents }))
      .sort((a, b) => delta(b.cents) - delta(a.cents) || b.cents[0]! - a.cents[0]! || a.categoryId.localeCompare(b.categoryId)),
  };
}
