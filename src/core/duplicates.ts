import type { Category, RecurringRule, Transaction } from './types';

/**
 * Doppioni: voci con identificativo diverso ma stesso contenuto (tipo, importo, data, nota e nome della
 * categoria). Nascono quando gli stessi dati vengono inseriti o importati separatamente su due dispositivi.
 * La categoria si confronta per nome, perché quelle create due volte hanno identificativi diversi.
 * Voci uguali su conti diversi sono movimenti diversi; una voce senza conto può essere la copia di una che ce l'ha.
 */
export interface DuplicateGroup<T> {
  items: T[];
  /** Id proposti per l'eliminazione: metà del gruppo, così due spese uguali e vere, raddoppiate, restano due. */
  extra: string[];
}

function group<T extends { id: string }>(list: T[], key: (x: T) => string, rank: (x: T) => string): DuplicateGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    map.set(k, [...(map.get(k) ?? []), x]);
  }
  return [...map.values()]
    .filter((items) => items.length > 1)
    .map((items) => {
      const sorted = [...items].sort((a, b) => rank(a).localeCompare(rank(b)));
      return { items: sorted, extra: sorted.slice(sorted.length - Math.floor(sorted.length / 2)).map((x) => x.id) };
    });
}

const catName = (categories: Category[]) => {
  const names = new Map(categories.map((c) => [c.id, c.name.trim().toLowerCase()]));
  return (id: string) => names.get(id) ?? id;
};

export function duplicateTransactions(list: Transaction[], categories: Category[]): DuplicateGroup<Transaction>[] {
  const name = catName(categories);
  const key = (x: Transaction) =>
    JSON.stringify([x.type, x.amountCents, x.date, x.note.trim().toLowerCase(), name(x.categoryId), x.personId ?? '']);
  const accounts = new Map<string, Set<string>>();
  for (const x of list) if (x.accountId) accounts.set(key(x), (accounts.get(key(x)) ?? new Set()).add(x.accountId));
  return group(
    list,
    (x) => ((accounts.get(key(x))?.size ?? 0) > 1 ? `${key(x)}|${x.accountId ?? ''}` : key(x)),
    // Prima (quindi conservate) le voci con scontrino, poi quelle con il conto, poi le più vecchie.
    (x) => `${x.receiptId ? 0 : 1}|${x.accountId ? 0 : 1}|${x.createdAt}|${x.id}`,
  ).sort((a, b) => b.items[0]!.date.localeCompare(a.items[0]!.date));
}

export function duplicateRules(list: RecurringRule[], categories: Category[]): DuplicateGroup<RecurringRule>[] {
  const name = catName(categories);
  return group(
    list,
    (x) => JSON.stringify([x.type, x.amountCents, x.frequency, x.startDate, x.note.trim().toLowerCase(), name(x.categoryId)]),
    (x) => x.id,
  );
}
