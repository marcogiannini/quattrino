import type { Transaction, TxType } from './types';

const clean = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s: string): string[] => [...new Set(clean(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))];

/**
 * Categoria proposta per una descrizione, imparata dai movimenti passati dello stesso tipo.
 * Una nota identica pesa più delle parole in comune; a parità vince il movimento più recente.
 * `txs` va passato dal più recente al più vecchio. Senza indizi restituisce undefined.
 */
export function suggestCategory(note: string, type: TxType, txs: readonly Transaction[], allowed: ReadonlySet<string>): string | undefined {
  const full = clean(note).trim();
  const wanted = words(note);
  if (!wanted.length) return undefined;
  const score = new Map<string, number>();
  for (const x of txs) {
    if (x.type !== type || !x.note || !allowed.has(x.categoryId)) continue;
    let points = 0;
    if (clean(x.note).trim() === full) points = 100;
    else {
      const have = new Set(words(x.note));
      points = wanted.filter((w) => have.has(w)).length;
    }
    if (points) score.set(x.categoryId, (score.get(x.categoryId) ?? 0) + points);
  }
  // La mappa conserva l'ordine di inserimento (dal più recente): l'ordinamento stabile risolve i pareggi.
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0];
}
