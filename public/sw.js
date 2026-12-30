/* Service worker minimale: l'app resta apribile offline dopo la prima visita.
 * Strategia "rete prima, cache come ripiego" solo per le risorse della propria origine:
 * le chiamate verso Google (altra origine) non vengono mai intercettate né messe in cache.
 * Il modello per leggere gli scontrini sta in una cache sua (src/scan/model.ts), che qui non si tocca. */
const CACHE = 'quattrino-shell-v3';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && !k.startsWith('quattrino-scan-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Le risposte del server e dell'accesso non vanno mai in cache: offline devono fallire, non sembrare aggiornate.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__auth/')) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});
