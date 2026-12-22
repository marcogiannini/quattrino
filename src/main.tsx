import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Ledger } from './core/ledger';
import { coreMessage, detectLocale, langOf, translator } from './i18n';
import { IndexedDbStorage } from './storage/indexedDb';
import { SecureStorage } from './storage/secureStorage';
import { LockScreen } from './ui/LockScreen';
import { App } from './ui/App';
import '@fontsource-variable/archivo/wdth.css';
import './ui/styles.css';
import { applyTheme } from './ui/theme';

async function boot(): Promise<void> {
  applyTheme();
  const root = createRoot(document.getElementById('root')!);
  try {
    const idb = new IndexedDbStorage();
    let secure = new SecureStorage(idb);
    if (await SecureStorage.isLocked(idb)) {
      const t = translator(langOf(detectLocale()));
      secure = await new Promise<SecureStorage>((resolve) => {
        root.render(<LockScreen idb={idb} t={t} onUnlocked={resolve} />);
      });
    }
    const ledger = await Ledger.open(secure, { locale: detectLocale() });
    // Chiede al browser di non eliminare i dati locali sotto pressione di spazio (best effort).
    void navigator.storage?.persist?.();
    root.render(
      <StrictMode>
        <App ledger={ledger} secure={secure} />
      </StrictMode>,
    );
  } catch (e) {
    const lang = langOf(detectLocale());
    const t = translator(lang);
    root.render(
      <main className="fatal">
        <h1>{t('fatal.title')}</h1>
        <p>{e instanceof Error ? coreMessage(lang, e.message) : String(e)}</p>
        <p>{t('fatal.help')}</p>
      </main>,
    );
  }
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  }
}

void boot();
