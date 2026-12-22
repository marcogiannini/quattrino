import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PassphraseCipher } from '../core/crypto';
import type { Ledger } from '../core/ledger';
import { SyncEngine, type SyncReport } from '../core/sync/engine';
import { GisTokenProvider } from '../core/sync/googleAuth';
import { GoogleDriveRemote } from '../core/sync/googleDrive';
import { SyncError, type RemoteStore } from '../core/sync/remote';
import { ServerRemote } from '../core/sync/serverRemote';
import { errorText, useT } from './common';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'needs-auth' | 'error';

export interface SyncUi {
  status: SyncStatus;
  message: string;
  lastAt: number | null;
  report: SyncReport | null;
  /** Client ID salvato (solo l'ID, mai token o passphrase). */
  clientId: string;
  provider: SyncProvider;
  accessKey: string;
  /** In passato l'utente ha attivato la sync su questo dispositivo, ma la sessione va ripresa. */
  wasEnabled: boolean;
  connect(input: ConnectInput): Promise<void>;
  syncNow(): Promise<void>;
  disconnect(): Promise<void>;
}

const KEY = 'quattrino.sync.v1';
export type SyncProvider = 'server' | 'google';
interface Config {
  enabled: boolean;
  provider: SyncProvider;
  clientId: string;
  /** Chiave di accesso al server personale: dà accesso solo a dati già cifrati (la passphrase non viene mai salvata). */
  accessKey: string;
}
export interface ConnectInput {
  provider: SyncProvider;
  clientId: string;
  accessKey: string;
  passphrase: string;
  /** Si è entrati nel sito con email e password: la chiave del server non serve. */
  siteLogin?: boolean;
}

function loadConfig(): Config {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<Config>;
      if (typeof o.clientId === 'string') {
        return {
          enabled: o.enabled === true,
          provider: o.provider === 'google' ? 'google' : 'server',
          clientId: o.clientId,
          accessKey: typeof o.accessKey === 'string' ? o.accessKey : '',
        };
      }
    }
  } catch {
    /* archiviazione non disponibile: si riparte da zero */
  }
  return { enabled: false, provider: 'server', accessKey: '', clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '' };
}

function saveConfig(c: Config): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* ignorato */
  }
}

/**
 * Collega il motore di sincronizzazione alla UI. La passphrase e il token Google restano
 * SOLO in memoria: dopo un riavvio l'utente deve riconnettersi (richiede comunque un gesto
 * dell'utente per il popup di Google). Con un guscio nativo si userà il portachiavi del sistema.
 */
export function useSync(ledger: Ledger): SyncUi {
  const tNow = useT(ledger);
  const tRef = useRef(tNow);
  tRef.current = tNow;
  const t = useCallback<typeof tNow>((k, p) => tRef.current(k, p), []);
  const rev = useSyncExternalStore(ledger.subscribe, () => ledger.revision, () => ledger.revision);
  const [cfg, setCfg] = useState(loadConfig);
  const session = useRef<{ engine: SyncEngine; auth: GisTokenProvider | null } | null>(null);
  const [st, setSt] = useState<Pick<SyncUi, 'status' | 'message' | 'lastAt' | 'report'>>({
    status: 'off',
    message: '',
    lastAt: null,
    report: null,
  });

  const run = useCallback(async () => {
    const s = session.current;
    if (!s) return;
    setSt((p) => ({ ...p, status: 'syncing', message: t('sy.running') }));
    try {
      const report = await s.engine.sync();
      const wrong = report.errors.some((e) => e.reason === 'wrong-passphrase');
      const newer = report.errors.some((e) => e.reason === 'newer-schema');
      setSt({
        status: report.errors.length ? 'error' : 'idle',
        message: wrong ? t('sy.wrongPass') : newer ? t('sy.newer') : report.errors.length ? t('sy.unreadable') : t('sy.synced'),
        lastAt: report.at,
        report,
      });
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'remote';
      setSt((p) => ({
        ...p,
        status: kind === 'offline' ? 'offline' : kind === 'auth' ? 'needs-auth' : 'error',
        message: kind === 'offline' ? t('sy.offline') : errorText(e, ledger),
      }));
    }
  }, [ledger]);

  // Sincronizzazione automatica dopo le modifiche (con attesa), non in caso di errori in sospeso.
  useEffect(() => {
    if (!session.current || !ledger.getState().dirty) return;
    if (st.status !== 'idle') return;
    const t = setTimeout(() => void run(), 4000);
    return () => clearTimeout(t);
  }, [rev, st.status, ledger, run]);

  // Al ritorno della rete o dell'attenzione dell'utente.
  useEffect(() => {
    const onOnline = () => void run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [run]);

  const connect = useCallback(
    async (input: ConnectInput) => {
      if (input.passphrase.length < 8) throw new Error(t('sy.passShort'));
      let remote: RemoteStore;
      let auth: GisTokenProvider | null = null;
      if (input.provider === 'server') {
        const key = input.siteLogin ? '' : input.accessKey.trim();
        if (!input.siteLogin && key.length < 32) throw new Error(t('sy.needKey'));
        remote = new ServerRemote({ accessKey: key });
      } else {
        const id = input.clientId.trim();
        if (!id) throw new Error(t('sy.needClientId'));
        auth = new GisTokenProvider(id);
        await auth.connect();
        remote = new GoogleDriveRemote({ getToken: auth.getToken });
      }
      session.current = { engine: new SyncEngine(ledger, remote, new PassphraseCipher(input.passphrase)), auth };
      const next: Config = {
        enabled: true,
        provider: input.provider,
        clientId: input.provider === 'google' ? input.clientId.trim() : cfg.clientId,
        accessKey: input.provider === 'server' ? (input.siteLogin ? '' : input.accessKey.trim()) : cfg.accessKey,
      };
      setCfg(next);
      saveConfig(next);
      await run();
    },
    [ledger, run, t, cfg],
  );

  const disconnect = useCallback(async () => {
    const s = session.current;
    session.current = null;
    await s?.auth?.disconnect();
    const next = { ...cfg, enabled: false };
    setCfg(next);
    saveConfig(next);
    setSt({ status: 'off', message: '', lastAt: null, report: null });
  }, [cfg]);

  return { ...st, clientId: cfg.clientId, provider: cfg.provider, accessKey: cfg.accessKey, wasEnabled: cfg.enabled, connect, syncNow: run, disconnect };
}
