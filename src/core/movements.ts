import type { Transaction, Transfer } from './types';

/** Una riga dell'elenco dei movimenti: una spesa/entrata oppure un trasferimento tra conti, che non entra nei totali. */
export type Movement = { kind: 'tx'; id: string; date: string; tx: Transaction } | { kind: 'transfer'; id: string; date: string; transfer: Transfer };

/** Dal più recente. Nello stesso giorno conta quando sono stati inseriti (per un trasferimento, l'ultima modifica). */
export function movements(txs: readonly Transaction[], transfers: readonly Transfer[]): Movement[] {
  const at = (m: Movement): string => (m.kind === 'tx' ? m.tx.createdAt : m.transfer.updatedAt);
  return [
    ...txs.map((tx): Movement => ({ kind: 'tx', id: tx.id, date: tx.date, tx })),
    ...transfers.map((transfer): Movement => ({ kind: 'transfer', id: transfer.id, date: transfer.date, transfer })),
  ].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
}
