import { useState, type FormEvent } from 'react';
import { CryptoError, PassphraseCipher } from '../core/crypto';
import type { TFn } from '../i18n';
import { SecureStorage } from '../storage/secureStorage';
import type { IndexedDbStorage } from '../storage/indexedDb';

/** Schermata di sblocco: la passphrase decifra i dati locali; dopo ripetuti errori si rallenta. */
export function LockScreen({ idb, t, onUnlocked }: { idb: IndexedDbStorage; t: TFn; onUnlocked: (s: SecureStorage) => void }) {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fails, setFails] = useState(0);
  const [until, setUntil] = useState(0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const wait = Math.ceil((until - Date.now()) / 1000);
    if (wait > 0) return setError(t('lock.wait', { s: wait }));
    if (!pass) return;
    setBusy(true);
    try {
      const s = new SecureStorage(idb, new PassphraseCipher(pass));
      await s.load(); // lancia se la passphrase è errata o i dati sono alterati
      onUnlocked(s);
    } catch (err) {
      const n = fails + 1;
      setFails(n);
      if (n >= 3) setUntil(Date.now() + Math.min(60, 2 ** (n - 2)) * 1000);
      setError(err instanceof CryptoError && err.code === 'auth-failed' ? t('lock.wrong') : t('lock.fail'));
      setPass('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="fatal">
      <h1>{t('lock.title')}</h1>
      <p>{t('lock.help')}</p>
      <form onSubmit={submit} noValidate>
        <label>
          {t('lock.pass')}
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" autoFocus />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{t('lock.unlock')}</button>
      </form>
    </main>
  );
}
