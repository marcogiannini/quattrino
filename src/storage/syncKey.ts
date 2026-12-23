/**
 * La chiave di sincronizzazione ricordata su questo dispositivo, in un archivio IndexedDB a parte.
 * È una CryptoKey non estraibile (vedi passphraseMaterial): non contiene la passphrase leggibile.
 * Tutte le operazioni sono "al meglio": se l'archivio non è disponibile si chiede di nuovo la frase.
 */
const DB = 'quattrino-keys';
const STORE = 'keys';

function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined);
  return new Promise<T | undefined>((resolve) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => resolve(undefined);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(STORE, mode);
        const req = op(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          resolve(undefined);
        };
      } catch {
        db.close();
        resolve(undefined);
      }
    };
  });
}

export const saveSyncKey = (key: CryptoKey): Promise<unknown> => run('readwrite', (s) => s.put(key, 'sync'));
export const loadSyncKey = async (): Promise<CryptoKey | undefined> => (await run('readonly', (s) => s.get('sync'))) as CryptoKey | undefined;
export const clearSyncKey = (): Promise<unknown> => run('readwrite', (s) => s.delete('sync'));
