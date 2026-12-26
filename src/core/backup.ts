import { categoryName, translator, type Key, type TFn } from '../i18n';
import { centsToInput } from './money';
import { DEFAULT_KDF_ITERATIONS, PassphraseCipher, CryptoError, isEncryptedBlob, utf8 } from './crypto';
import { outgoingSnapshot, parseSnapshot, SnapshotError } from './snapshot';
import { SHARED_PERSON, type Category, type Person, type Snapshot, type Transaction } from './types';

/**
 * Backup/ripristino su file, indipendente da qualsiasi cloud: può essere salvato in
 * una cartella sincronizzata da Drive, iCloud, OneDrive, Dropbox o Syncthing.
 */

export interface BackupOptions {
  /** Se assente il backup è JSON in chiaro (sconsigliato: contiene dati finanziari). */
  passphrase?: string;
  iterations?: number;
  now?: () => Date;
}

const activeOnly = <T extends { deleted?: true }>(r: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(r).filter(([, v]) => !v.deleted));

export async function exportBackup(snapshot: Snapshot, opts: BackupOptions = {}): Promise<Uint8Array> {
  const clean: Snapshot = {
    ...snapshot,
    transactions: activeOnly(snapshot.transactions),
    categories: activeOnly(snapshot.categories),
    budgets: activeOnly(snapshot.budgets),
    recurring: activeOnly(snapshot.recurring),
    accounts: activeOnly(snapshot.accounts),
    transfers: activeOnly(snapshot.transfers),
    goals: activeOnly(snapshot.goals),
    people: activeOnly(snapshot.people),
  };
  const payload = utf8.enc(
    JSON.stringify({ app: 'quattrino', format: 1, exportedAt: (opts.now?.() ?? new Date()).toISOString(), snapshot: outgoingSnapshot(clean) }),
  );
  if (!opts.passphrase) return payload;
  return new PassphraseCipher(opts.passphrase, opts.iterations ?? DEFAULT_KDF_ITERATIONS).encrypt(payload);
}

export class BackupError extends Error {
  constructor(
    readonly code: 'passphrase-required' | 'wrong-passphrase' | 'corrupt' | 'newer-schema',
    message: string,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export async function readBackup(bytes: Uint8Array, opts: { passphrase?: string } = {}): Promise<Snapshot> {
  let plain = bytes;
  if (isEncryptedBlob(bytes)) {
    if (!opts.passphrase) throw new BackupError('passphrase-required', 'Il backup è cifrato: serve la passphrase.');
    try {
      plain = await new PassphraseCipher(opts.passphrase).decrypt(bytes);
    } catch (e) {
      if (e instanceof CryptoError && e.code === 'auth-failed') {
        throw new BackupError('wrong-passphrase', 'Passphrase errata oppure file alterato.');
      }
      throw new BackupError('corrupt', 'File di backup non valido.');
    }
  }
  try {
    const doc: unknown = JSON.parse(utf8.dec(plain));
    if (typeof doc !== 'object' || doc === null || (doc as { app?: unknown }).app !== 'quattrino') {
      throw new BackupError('corrupt', 'Il file non è un backup di Quattrino.');
    }
    return parseSnapshot((doc as { snapshot?: unknown }).snapshot);
  } catch (e) {
    if (e instanceof BackupError) throw e;
    if (e instanceof SnapshotError) {
      throw new BackupError(e.code === 'newer-schema' ? 'newer-schema' : 'corrupt', e.message);
    }
    throw new BackupError('corrupt', 'File di backup non valido.');
  }
}

// ------------------------------------------------------------------------ CSV

const quote = (v: string): string => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Testo scritto dall'utente (categoria, nota): neutralizza le "formule" (=, +, -, @) che i
 * fogli di calcolo eseguirebbero (CSV injection). Gli importi, generati da noi, restano numeri.
 */
const textCell = (v: string): string => quote(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** Nome della persona di un movimento; null se non si usano le persone (la colonna allora non c'è). */
export function personNames(people: readonly Person[], t: TFn): ((x: Transaction) => string) | null {
  if (people.length === 0) return null;
  const names = new Map(people.map((p) => [p.id, p.name]));
  names.set(SHARED_PERSON, t('pe.shared'));
  return (x) => (x.personId && names.get(x.personId)) || '';
}

/** CSV per Excel italiano: separatore ";", decimali con virgola, BOM UTF-8. Intestazioni e nomi nella lingua `t`. */
export function transactionsToCsv(txs: readonly Transaction[], categories: readonly Category[], t: TFn = translator('it'), people: readonly Person[] = []): string {
  const who = personNames(people, t);
  const names = new Map(categories.map((c) => [c.id, categoryName(t, c)]));
  const rows = [t('csv.header') + (who ? `;${quote(t('pe.person'))}` : '')];
  const payName = (x: Transaction) => (x.payment ? t(`pay.${x.payment}` as Key) : '');
  for (const x of [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1))) {
    rows.push(
      [
        x.date,
        x.type === 'income' ? t('csv.income') : t('csv.expense'),
        textCell(names.get(x.categoryId) ?? t('csv.removed')),
        centsToInput(x.type === 'income' ? x.amountCents : -x.amountCents),
        payName(x),
        textCell(x.note),
        ...(who ? [textCell(who(x))] : []),
      ].join(';'),
    );
  }
  return '﻿' + rows.join('\r\n') + '\r\n';
}
