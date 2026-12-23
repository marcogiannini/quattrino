import { useEffect, useState } from 'react';

/** Versione pubblicata sul sito, se diversa da quella in esecuzione (scheda rimasta aperta da prima). */
export function useNewVersion(): string | null {
  const [next, setNext] = useState<string | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let alive = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('./version.json', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<{ version?: unknown }>) : null))
        .then((j) => alive && typeof j?.version === 'string' && setNext(j.version === __APP_VERSION__ ? null : j.version))
        .catch(() => undefined);
    };
    check();
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 30 * 60_000);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, []);
  return next;
}
