import type { ImportReceipt } from '../core/ledger';

/** Ricevuta dell'ultima importazione: resta su questo dispositivo e non si sincronizza. */
const KEY = 'quattrino.lastImport';

export function readLastImport(): ImportReceipt | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ImportReceipt | null;
    return r && typeof r.from === 'string' && typeof r.to === 'string' && Array.isArray(r.categories) ? r : null;
  } catch {
    return null;
  }
}

export function writeLastImport(r: ImportReceipt | null): void {
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r));
    else localStorage.removeItem(KEY);
  } catch {
    // Senza spazio locale l'importazione resta valida: manca solo il pulsante per annullarla.
  }
}
