import { categoryName, translator, type Key, type TFn } from '../i18n';
import { personNames } from './backup';
import type { Category, Person, Transaction } from './types';

/** Movimenti come tabella tipizzata, comune a tutti i formati di esportazione tranne CSV e .xlsx. */
export type ExportCell = string | { date: string } | { cents: number };
export interface ExportTable {
  header: string[];
  rows: ExportCell[][];
  /** Larghezza delle colonne, in caratteri. */
  widths: number[];
}

export function exportTable(txs: readonly Transaction[], categories: readonly Category[], t: TFn = translator('it'), people: readonly Person[] = []): ExportTable {
  const who = personNames(people, t);
  const names = new Map(categories.map((c) => [c.id, categoryName(t, c)]));
  const sorted = [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1));
  return {
    header: [...t('csv.header').split(';'), ...(who ? [t('pe.person')] : [])],
    widths: [12, 10, 24, 12, 18, 40, ...(who ? [18] : [])],
    rows: sorted.map((x) => [
      { date: x.date },
      x.type === 'income' ? t('csv.income') : t('csv.expense'),
      names.get(x.categoryId) ?? t('csv.removed'),
      { cents: x.type === 'income' ? x.amountCents : -x.amountCents },
      x.payment ? t(`pay.${x.payment}` as Key) : '',
      x.note,
      ...(who ? [who(x)] : []),
    ]),
  };
}
