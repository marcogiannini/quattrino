/**
 * Foto degli scontrini. Non stanno nei dati sincronizzati (li appesantirebbero a ogni modifica):
 * sul dispositivo vivono in un archivio a parte, sul server in una tabella a parte.
 * Funzionano sui siti con accesso (sessione del sito), dove il server può conservarle.
 */

const DB = 'quattrino-receipts';
const STORE = 'files';

interface Item {
  id: string;
  data: Uint8Array;
  /** Non ancora arrivata al server. */
  pending: boolean;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

async function upload(id: string, data: Uint8Array, f: typeof fetch): Promise<boolean> {
  try {
    const r = await f(`/api/receipts/${id}`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: data as BodyInit });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Salva una foto e restituisce il suo id. Con `keepLocal: false` (blocco locale attivo: niente copie
 * in chiaro sul dispositivo) serve la rete, altrimenti l'errore viene segnalato.
 */
export async function saveReceipt(data: Uint8Array, keepLocal: boolean, f: typeof fetch = fetch): Promise<string> {
  const id = `rc-${crypto.randomUUID()}`;
  if (!keepLocal) {
    if (!(await upload(id, data, f))) throw new Error('receipt-upload');
    return id;
  }
  await tx('readwrite', (s) => s.put({ id, data, pending: true } satisfies Item));
  if (await upload(id, data, f)) await tx('readwrite', (s) => s.put({ id, data, pending: false } satisfies Item));
  return id;
}

/** Riprova a spedire le foto rimaste sul dispositivo. */
export async function flushReceipts(f: typeof fetch = fetch): Promise<void> {
  const all = await tx<Item[]>('readonly', (s) => s.getAll() as IDBRequest<Item[]>);
  for (const it of all) {
    if (it.pending && (await upload(it.id, it.data, f))) await tx('readwrite', (s) => s.put({ ...it, pending: false }));
  }
}

export async function loadReceipt(id: string, keepLocal: boolean, f: typeof fetch = fetch): Promise<Uint8Array | null> {
  const local = await tx<Item | undefined>('readonly', (s) => s.get(id) as IDBRequest<Item | undefined>);
  if (local) return local.data;
  try {
    const r = await f(`/api/receipts/${id}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return null;
    const data = new Uint8Array(await r.arrayBuffer());
    if (keepLocal) await tx('readwrite', (s) => s.put({ id, data, pending: false } satisfies Item));
    return data;
  } catch {
    return null;
  }
}

/** Ridimensiona e comprime la foto (lato lungo 1600 px, JPEG) fino a stare nel limite del server. */
export async function compressImage(file: Blob, maxBytes = 600 * 1024): Promise<Uint8Array> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let side = 1600;
  for (;;) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.72));
    if (!blob) throw new Error('receipt-image');
    if (blob.size <= maxBytes || side <= 600) return new Uint8Array(await blob.arrayBuffer());
    side = Math.round(side * 0.75);
  }
}
