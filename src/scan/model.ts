/**
 * Il modello che legge gli scontrini: non è nell'app, si scarica una volta, su richiesta, e resta nel browser.
 * Sta nel repository dell'app Android, fermo a un commit preciso (lo stesso indirizzo è nella CSP, public/_headers).
 */
const SOURCE = 'https://raw.githubusercontent.com/marcogiannini/quattrino-android/0eaa73fed8ab6bfe23780644cd2b2ce9005eb47f/';
/** Il service worker (public/sw.js) non deve svuotare questa cache quando aggiorna l'app. */
export const MODEL_CACHE = 'quattrino-scan-v6';

const PARTS = [
  { name: 'v6-det.onnx', size: 9_929_594, sha256: '090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f' },
  { name: 'v6-rec.onnx', size: 21_234_383, sha256: '6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884' },
] as const;
const TOTAL = PARTS.reduce((n, p) => n + p.size, 0);

export async function modelReady(): Promise<boolean> {
  try {
    const cache = await caches.open(MODEL_CACHE);
    return (await Promise.all(PARTS.map((p) => cache.match(SOURCE + p.name)))).every(Boolean);
  } catch {
    return false;
  }
}

/** Scarica i file mancanti; `onProgress` riceve un valore da 0 a 1. */
export async function downloadModel(onProgress: (done: number) => void, signal: AbortSignal): Promise<void> {
  const cache = await caches.open(MODEL_CACHE);
  let done = 0;
  for (const part of PARTS) {
    if (await cache.match(SOURCE + part.name)) {
      done += part.size;
      continue;
    }
    const res = await fetch(SOURCE + part.name, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok || !res.body) throw new Error('scan-download');
    const data = new Uint8Array(part.size);
    let at = 0;
    for (const reader = res.body.getReader(); ; ) {
      const { done: end, value } = await reader.read();
      if (end) break;
      if (at + value.length > part.size) throw new Error('scan-size');
      data.set(value, at);
      at += value.length;
      onProgress((done + at) / TOTAL);
    }
    // Un file incompleto o diverso da quello previsto non si usa.
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (at !== part.size || hash !== part.sha256) throw new Error('scan-hash');
    await cache.put(SOURCE + part.name, new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } }));
    done += part.size;
  }
}

export async function deleteModel(): Promise<void> {
  await caches.delete(MODEL_CACHE);
}

export async function modelFiles(): Promise<[ArrayBuffer, ArrayBuffer]> {
  const cache = await caches.open(MODEL_CACHE);
  const get = async (name: string) => {
    const hit = await cache.match(SOURCE + name);
    if (!hit) throw new Error('scan-model');
    return hit.arrayBuffer();
  };
  return [await get(PARTS[0].name), await get(PARTS[1].name)];
}
