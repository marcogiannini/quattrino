import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PassphraseCipher, passphraseMaterial } from '../core/crypto';
import { clearSyncKey, loadSyncKey, saveSyncKey } from '../storage/syncKey';
import type { Ledger } from '../core/ledger';
import { SyncEngine, type Codec, type SyncReport } from '../core/sync/engine';
import { plainCodec } from '../core/sync/plainCodec';
import { GisTokenProvider } from '../core/sync/googleAuth';
import { GoogleDriveRemote } from '../core/sync/googleDrive';
import { SyncError, type RemoteStore } from '../core/sync/remote';
import { ServerRemote } from '../core/sync/serverRemote';
import { errorText, useT } from './common';
import { flushReceipts } from '../storage/receipts';
import { parseSnapshot } from '../core/snapshot';
import { utf8 } from '../core/crypto';
import type { Snapshot } from '../core/types';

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
  /** Sito con accesso: i dati vanno direttamente sul server, senza configurare nulla. */
  direct: boolean;
  /** La passphrase inserita non apre i dati già presenti sul server. */
  mismatch: boolean;
  connect(input: ConnectInput): Promise<void>;
  /** Ricifra i dati sul server con una nuova passphrase (server personale). */
  changePassphrase(next: string): Promise<void>;
  /** Cancella i dati sul server e li ricrea da questo dispositivo. */
  resetRemote(input: ConnectInput): Promise<void>;
  /** Dimentica la chiave ricordata (per esempio quando si attiva il blocco locale). */
  forgetKey(): Promise<void>;
  syncNow(): Promise<void>;
  /** Copie giornaliere conservate dal server personale. */
  listCopies(): Promise<{ day: string; name: string }[]>;
  readCopy(day: string, name: string): Promise<Snapshot>;
  disconnect(): Promise<void>;
}

const KEY = 'quattrino.sync.v1';
const DIRECT_KEY = 'quattrino.direct';

/** Il sito ha l'accesso con email e password? Senza rete vale l'ultima risposta ricevuta. */
async function siteHasLogin(): Promise<boolean> {
  try {
    const r = await fetch('/__auth/status', { cache: 'no-store', credentials: 'same-origin' });
    const j = r.ok && (r.headers.get('Content-Type') ?? '').includes('json') ? ((await r.json()) as { enabled?: boolean }) : null;
    const on = j?.enabled === true;
    if (on) localStorage.setItem(DIRECT_KEY, '1');
    else localStorage.removeItem(DIRECT_KEY);
    return on;
  } catch {
    return readDirect();
  }
}
function readDirect(): boolean {
  try {
    return localStorage.getItem(DIRECT_KEY) === '1';
  } catch {
    return false;
  }
}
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

type Session = { engine: SyncEngine; auth: GisTokenProvider | null; remote: RemoteStore; codec: Codec };
const DEVICE_FILE = /^snap-[0-9a-f]{8}\.quattrino$/;

/**
 * Collega il motore di sincronizzazione alla UI. La passphrase non viene mai salvata; con il server
 * personale si ricorda sul dispositivo una chiave non estraibile, così la sincronizzazione riparte da
 * sola. Non la si ricorda quando è attivo il blocco locale. Il token Google resta solo in memoria.
 */
export function useSync(ledger: Ledger, lock?: { readonly enabled: boolean }): SyncUi {
  const tNow = useT(ledger);
  const tRef = useRef(tNow);
  tRef.current = tNow;
  const t = useCallback<typeof tNow>((k, p) => tRef.current(k, p), []);
  const rev = useSyncExternalStore(ledger.subscribe, () => ledger.revision, () => ledger.revision);
  const [cfg, setCfg] = useState(loadConfig);
  const session = useRef<Session | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const [direct, setDirect] = useState(readDirect);
  const lockRef = useRef(lock);
  lockRef.current = lock;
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
      if (session.current !== s) return;
      // Le foto rimaste in attesa partono quando il server risponde.
      if (s.codec === plainCodec) void flushReceipts().catch(() => undefined);
      if (wrong) {
        // Passphrase sbagliata o cambiata altrove: si smette di usarla e si chiede quella giusta.
        session.current = null;
        setMismatch(true);
        setSt({ status: 'off', message: t('sy.wrongPass'), lastAt: null, report });
        await clearSyncKey();
        return;
      }
      setSt({
        status: report.errors.length ? 'error' : 'idle',
        message: newer ? t('sy.newer') : report.errors.length ? t('sy.unreadable') : t('sy.synced'),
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
    const t = setTimeout(() => void run(), 1000);
    return () => clearTimeout(t);
  }, [rev, st.status, ledger, run]);

  // Con l'app aperta si controlla ogni minuto se altri dispositivi hanno scritto qualcosa.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void run();
    }, 60_000);
    return () => clearInterval(timer);
  }, [run]);

  // All'avvio: su un sito con accesso si usa subito il server; altrimenti si riprende con la chiave ricordata.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let alive = true;
    const attach = (accessKey: string, codec: Codec) => {
      const remote = new ServerRemote({ accessKey });
      session.current = { engine: new SyncEngine(ledger, remote, codec), auth: null, remote, codec };
    };
    void (async () => {
      const site = await siteHasLogin();
      if (!alive) return;
      setDirect(site);
      if (site) {
        await clearSyncKey();
        if (!alive) return;
        attach('', plainCodec);
        ledger.forceResync();
        await run();
        return;
      }
      const saved = loadConfig();
      if (!saved.enabled || saved.provider !== 'server' || lockRef.current?.enabled) return;
      const key = await loadSyncKey();
      if (!alive || !key || session.current) return;
      attach(saved.accessKey, new PassphraseCipher(key));
      await run();
    })();
    return () => {
      alive = false;
    };
  }, [ledger, run]);

  // Al ritorno della rete o dell'attenzione dell'utente.
  useEffect(() => {
    const onOnline = () => void run();
    // Anche quando si lascia l'app: ciò che è in attesa parte subito.
    const onVisible = () => {
      if (document.visibilityState === 'visible' || ledger.getState().dirty) void run();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [run, ledger]);

  /** Prepara il server scelto; con una passphrase controlla subito che sia abbastanza lunga. */
  const open = useCallback(
    async (input: ConnectInput): Promise<{ remote: RemoteStore; auth: GisTokenProvider | null }> => {
      if (input.passphrase.length < 8) throw new Error(t('sy.passShort'));
      if (input.provider === 'server') {
        const key = input.siteLogin ? '' : input.accessKey.trim();
        if (!input.siteLogin && key.length < 32) throw new Error(t('sy.needKey'));
        return { remote: new ServerRemote({ accessKey: key }), auth: null };
      }
      const id = input.clientId.trim();
      if (!id) throw new Error(t('sy.needClientId'));
      const auth = new GisTokenProvider(id);
      await auth.connect();
      return { remote: new GoogleDriveRemote({ getToken: auth.getToken }), auth };
    },
    [t],
  );

  const start = useCallback(
    async (input: ConnectInput, remote: RemoteStore, auth: GisTokenProvider | null) => {
      const material = await passphraseMaterial(input.passphrase);
      const codec = new PassphraseCipher(material);
      session.current = { engine: new SyncEngine(ledger, remote, codec), auth, remote, codec };
      const next: Config = {
        enabled: true,
        provider: input.provider,
        clientId: input.provider === 'google' ? input.clientId.trim() : cfg.clientId,
        accessKey: input.provider === 'server' ? (input.siteLogin ? '' : input.accessKey.trim()) : cfg.accessKey,
      };
      setCfg(next);
      saveConfig(next);
      setMismatch(false);
      // Prima si salva la chiave: se la passphrase è sbagliata, run() la cancella.
      if (input.provider === 'server' && !lockRef.current?.enabled) await saveSyncKey(material);
      else await clearSyncKey();
      ledger.forceResync();
      await run();
    },
    [ledger, run, cfg],
  );

  const connect = useCallback(
    async (input: ConnectInput) => {
      const { remote, auth } = await open(input);
      await start(input, remote, auth);
    },
    [open, start],
  );

  const wipe = async (remote: RemoteStore) => {
    for (const f of await remote.list()) if (DEVICE_FILE.test(f.name)) await remote.remove(f.name);
  };

  const resetRemote = useCallback(
    async (input: ConnectInput) => {
      const { remote, auth } = await open(input);
      await wipe(remote);
      await start(input, remote, auth);
    },
    [open, start],
  );

  const changePassphrase = useCallback(
    async (next: string) => {
      const s = session.current;
      if (!s || cfg.provider !== 'server') return;
      if (next.length < 8) throw new Error(t('sy.passShort'));
      // Prima si raccoglie tutto dagli altri dispositivi: se qualcosa non si legge, non si cancella nulla.
      const report = await s.engine.sync();
      if (report.errors.length) throw new Error(t('sy.unreadable'));
      await wipe(s.remote);
      await start({ provider: 'server', clientId: '', accessKey: cfg.accessKey, passphrase: next, siteLogin: !cfg.accessKey }, s.remote, null);
    },
    [cfg, start, t],
  );

  const disconnect = useCallback(async () => {
    const s = session.current;
    session.current = null;
    await clearSyncKey();
    await s?.auth?.disconnect();
    const next = { ...cfg, enabled: false };
    setCfg(next);
    saveConfig(next);
    setMismatch(false);
    setSt({ status: 'off', message: '', lastAt: null, report: null });
  }, [cfg]);

  const forgetKey = useCallback(async () => {
    await clearSyncKey();
  }, []);

  const listCopies = useCallback(async () => {
    const s = session.current;
    return s?.remote instanceof ServerRemote ? s.remote.copies() : [];
  }, []);
  const readCopy = useCallback(async (day: string, name: string) => {
    const s = session.current;
    if (!(s?.remote instanceof ServerRemote)) throw new Error(t('hi.unavailable'));
    const doc = JSON.parse(utf8.dec(await s.codec.decrypt(await s.remote.readCopy(day, name)))) as { snapshot?: unknown };
    return parseSnapshot(doc.snapshot);
  }, [t]);

  return { ...st, listCopies, readCopy, clientId: cfg.clientId, provider: cfg.provider, accessKey: cfg.accessKey, wasEnabled: cfg.enabled, connect, syncNow: run, disconnect, mismatch, changePassphrase, resetRemote, forgetKey, direct };
}
