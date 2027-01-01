import type { Img, Timing } from './ocr';
import type { Receipt } from './parse';

/** Serve un browser con WebAssembly, processi in secondo piano e una cache per il modello. */
export const scanSupported = (): boolean => typeof WebAssembly === 'object' && typeof Worker === 'function' && typeof caches === 'object';

/** Apre la foto riducendola, se serve, a 2000 punti di lato. */
async function pixels(file: Blob): Promise<Img> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return { w: canvas.width, h: canvas.height, px: ctx.getImageData(0, 0, canvas.width, canvas.height).data as Uint8ClampedArray };
}

/** Fa passare il motore dal service worker, che lo conserva: così anche la prima lettura riesce senza rete. */
export async function keepEngine(): Promise<void> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    await new Promise<void>((resolve, reject) => {
      worker.onerror = () => reject(new Error('scan-worker'));
      worker.onmessage = (e: MessageEvent<{ error?: string }>) => (e.data.error ? reject(new Error(e.data.error)) : resolve());
      worker.postMessage({ keep: true });
    });
  } finally {
    worker.terminate();
  }
}

/** Nullo se nella foto non c'è nessuna scritta; `onProgress` riceve un valore da 0 a 1. */
export async function scanPhoto(file: Blob, today: string, signal: AbortSignal, onProgress: (done: number) => void): Promise<Receipt | null> {
  const img = await pixels(file);
  signal.throwIfAborted();
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Receipt | null>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      worker.onerror = () => reject(new Error('scan-worker'));
      worker.onmessage = (e: MessageEvent<{ receipt?: Receipt | null; time?: Timing; error?: string; done?: number }>) => {
        if (e.data.done !== undefined) return onProgress(e.data.done);
        if (e.data.error) return reject(new Error(e.data.error));
        const t = e.data.time!;
        console.info(`Scontrino: ricerca ${(t.detect / 1000).toFixed(1)} s, lettura ${(t.read / 1000).toFixed(1)} s, ${t.boxes} scritte, ${t.passes} passaggi`);
        resolve(e.data.receipt ?? null);
      };
      worker.postMessage({ img, today }, [img.px.buffer as ArrayBuffer]);
    });
  } finally {
    worker.terminate();
  }
}
