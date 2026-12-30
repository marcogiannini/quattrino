import { Conflicts } from '../Conflicts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PeoplePanel } from '../People';
import { exportTransactions, TX_FORMATS, type TxFormat } from '../../core/exportFile';
import { BackupError, exportBackup, readBackup } from '../../core/backup';
import type { Ledger } from '../../core/ledger';
import type { CategoryKind } from '../../core/types';
import { LANGUAGES, langOf } from '../../i18n';
import { CategoryIcon, Icon, categoryName, errorText, useT, FileButton } from '../common';
import type { Key } from '../../i18n';
import type { IconName } from '../icons';
import { ImportPanel } from './ImportPanel';
import { RecurringPanel } from './Recurring';
import { markBackup } from '../reminders';
import { confirmAction, saveFile } from '../files';
import { AccountsPanel } from './Accounts';
import { HistoryPanel } from './History';
import { DuplicatesPanel } from './Duplicates';
import { ScanPanel } from '../Scan';
import type { SyncProvider, SyncUi } from '../useSync';
import { getTheme, setTheme, type Theme } from '../theme';
import type { SecureStorage } from '../../storage/secureStorage';

/** 48 caratteri esadecimali casuali (192 bit): la chiave di accesso al server. */
const generateKey = (): string => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');

const stamp = (): string => new Date().toISOString().slice(0, 10);

function Categories({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🏷️');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const add = (e: FormEvent) => {
    e.preventDefault();
    try {
      ledger.addCategory({ name, kind, icon });
      setName('');
      setError('');
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };
  const rename = () => {
    if (!editing) return;
    try {
      ledger.updateCategory(editing.id, { name: editing.name });
      setEditing(null);
      setError('');
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };

  return (
    <div className="card">
      <details className="fold">
      <summary><h2>{t('se.categories')} ({ledger.categories().length})</h2></summary>
      <ul className="list">
        {ledger.categories().map((c) => (
          <li key={c.id} style={{ opacity: c.archived ? 0.55 : 1 }}>
            <span className="dot" aria-hidden="true"><CategoryIcon category={c} size={18} /></span>
            {editing?.id === c.id ? (
              <>
                <input aria-label={t('se.newName')} value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} />
                <button className="btn sm primary" onClick={rename}>OK</button>
              </>
            ) : (
              <>
                <span className="grow">{categoryName(t, c)} <span className="muted small">· {t(`se.kind.${c.kind}`)}{c.archived ? ` · ${t('se.archivedTag')}` : ''}</span></span>
                <span className="actions">
                  <button className="btn sm" onClick={() => setEditing({ id: c.id, name: c.name })}>{t('se.rename')}</button>
                  <button className="btn sm" onClick={() => ledger.setCategoryArchived(c.id, !c.archived)}>{c.archived ? t('se.restore') : t('se.archive')}</button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      </details>
      <form onSubmit={add} style={{ marginTop: 12 }} noValidate>
        <h3>{t('se.newCategory')}</h3>
        <div className="row wrap newcat">
          <div style={{ width: 64 }}><input aria-label={t('se.icon')} value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={8} /></div>
          <div className="grow"><input aria-label={t('se.categoryName')} placeholder={t('se.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></div>
          <select aria-label={t('se.kindLabel')} style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
            <option value="expense">{t('common.expenses')}</option>
            <option value="income">{t('common.income')}</option>
            <option value="both">{t('common.both')}</option>
          </select>
          <button className="btn primary" type="submit">{t('se.add')}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </div>
  );
}

function SyncPanel({ ledger, sync }: { ledger: Ledger; sync: SyncUi }) {
  const t = useT(ledger);
  const [clientId, setClientId] = useState(sync.clientId);
  const [provider, setProvider] = useState<SyncProvider>(sync.provider);
  const [accessKey, setAccessKey] = useState(sync.accessKey);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const connected = sync.status !== 'off';
  // La conferma serve quando la passphrase si sceglie, non quando la si ridigita per riprendere.
  const confirmPass = !sync.wasEnabled && !sync.mismatch;
  const siteLogin = useSiteLogin();
  const state = ledger.getState();
  const [changing, setChanging] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');

  const change = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPass !== newPass2) return setError(t('sec.mismatch'));
    if (!(await confirmAction(t('sy.changeConfirm')))) return;
    setBusy(true);
    try {
      await sync.changePassphrase(newPass);
      setChanging(false);
      setNewPass('');
      setNewPass2('');
    } catch (err) {
      setError(errorText(err, ledger));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError('');
    if (!(await confirmAction(t('sy.resetConfirm')))) return;
    setBusy(true);
    try {
      await sync.resetRemote({ provider, clientId, accessKey, passphrase: pass, siteLogin });
      setPass('');
    } catch (err) {
      setError(errorText(err, ledger));
    } finally {
      setBusy(false);
    }
  };

  const connect = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (confirmPass && pass !== pass2) return setError(t('sec.mismatch'));
    setBusy(true);
    try {
      await sync.connect({ provider, clientId, accessKey, passphrase: pass, siteLogin });
      setPass('');
      setPass2('');
    } catch (err) {
      setError(errorText(err, ledger));
    } finally {
      setBusy(false);
    }
  };

  const conflicts = <Conflicts ledger={ledger} log={state.conflictLog} />;

  if (sync.direct) {
    return (
      <div className="card">
        <h2>{t('sy.directTitle')}</h2>
        <p className="muted small">{t('sy.directIntro')}</p>
        <p role="status">
          <strong>{sync.status === 'idle' && !state.dirty ? t('app.sync.saved') : sync.message || t('sy.running')}</strong>
          {sync.lastAt && <span className="muted small"> · {t('sy.lastUpdate', { time: new Date(sync.lastAt).toLocaleTimeString(ledger.settings.locale) })}</span>}
        </p>
        {state.dirty && <p className="muted small">{t('sy.pending')}</p>}
        <button className="btn" type="button" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}>{t('sy.directNow')}</button>
        {conflicts}
      </div>
    );
  }

  return (
    <div className="card">
      <h2>{t('sy.title')}</h2>
      <p className="muted small">{t('sy.intro')}</p>
      {connected ? (
        <>
          <p role="status">
            <strong>{sync.message || t('sy.connected')}</strong>
            {sync.lastAt && <span className="muted small"> · {t('sy.lastUpdate', { time: new Date(sync.lastAt).toLocaleTimeString(ledger.settings.locale) })}</span>}
          </p>
          {state.dirty && <p className="muted small">{t('sy.pending')}</p>}
          <div className="row wrap">
            <button className="btn primary" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}>{t('sy.now')}</button>
            <button className="btn" onClick={() => void sync.disconnect()}>{t('sy.disconnect')}</button>
            {sync.provider === 'server' && <button className="btn" type="button" aria-expanded={changing} onClick={() => { setChanging(!changing); setError(''); }}>{t('sy.change')}</button>}
          </div>
          {changing && (
            <form onSubmit={change} noValidate style={{ marginTop: 12 }}>
              <p className="muted small">{t('sy.changeHelp')}</p>
              <label>
                {t('sy.newPass')}
                <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} autoComplete="new-password" />
              </label>
              <label>
                {t('sec.pass2')}
                <input type="password" value={newPass2} onChange={(e) => setNewPass2(e.target.value)} autoComplete="new-password" />
              </label>
              <button className="btn primary" type="submit" disabled={busy}>{t('sy.change')}</button>
            </form>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {sync.status === 'needs-auth' && sync.provider === 'google' && <p className="error">{t('sy.expired')}</p>}
        </>
      ) : (
        <form onSubmit={connect} noValidate>
          {sync.mismatch ? <p className="error" role="alert">{t('sy.wrongPass')}</p> : sync.wasEnabled && <p className="muted small">{t('sy.resume')}</p>}
          <div className="seg" role="radiogroup" aria-label={t('sy.provider')}>
            {(['server', 'google'] as const).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={provider === p} aria-pressed={provider === p} onClick={() => setProvider(p)}>{t(`sy.p.${p}`)}</button>
            ))}
          </div>
          {provider === 'server' && siteLogin ? (
            <p className="muted small">{t('sy.siteLogin')}</p>
          ) : provider === 'server' ? (
            <label>
              {t('sy.accessKey')}
              <input type="password" value={accessKey} onChange={(e) => setAccessKey(e.target.value)} autoComplete="off" spellCheck={false} />
              <button className="btn sm" type="button" onClick={() => setAccessKey(generateKey())}>{t('sy.genKey')}</button>
            </label>
          ) : (
            <label>
              {t('sy.clientId')}
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" autoComplete="off" spellCheck={false} />
            </label>
          )}
          <label>
            {t('sy.passphrase')}
            <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
          </label>
          {confirmPass && (
            <label>
              {t('sec.pass2')}
              <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy}>{busy ? t('sy.connecting') : provider === 'server' ? t('sy.connectServer') : t('sy.connect')}</button>
          {sync.mismatch && provider === 'server' && (
            <>
              <p className="muted small" style={{ marginTop: 12 }}>{t('sy.resetHelp')}</p>
              <button className="btn danger" type="button" disabled={busy} onClick={() => void reset()}>{t('sy.reset')}</button>
            </>
          )}
          {!sync.mismatch && provider === 'server' && <p className="muted small">{t('sy.remember')}</p>}
        </form>
      )}
      {conflicts}
    </div>
  );
}

function BackupPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    try {
      const bytes = await exportBackup(ledger.getSnapshot(), { passphrase: pass || undefined });
      await saveFile(`quattrino-backup-${stamp()}.${pass ? 'quattrino' : 'json'}`, bytes as BlobPart, 'application/octet-stream');
      markBackup();
      setMsg({ ok: true, text: pass ? t('bk.savedEnc') : t('bk.savedPlain') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  const [format, setFormat] = useState<TxFormat>('csv');
  const doTransactions = async () => {
    try {
      const f = await exportTransactions(format, ledger.transactions(), ledger.categories(), t, ledger.people());
      await saveFile(`quattrino-${t('bk.csvName')}-${stamp()}.${format}`, f.data as BlobPart, f.mime);
      setMsg({ ok: true, text: t('bk.txSaved') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  const doImport = async () => {
    const f = file.current?.files?.[0];
    if (!f) return setMsg({ ok: false, text: t('bk.pickFile') });
    if (mode === 'replace' && !(await confirmAction(t('bk.confirmReplace')))) return;
    try {
      const snap = await readBackup(new Uint8Array(await f.arrayBuffer()), { passphrase: pass || undefined });
      if (mode === 'replace') ledger.replaceAll(snap);
      else ledger.applyRemote(snap);
      setMsg({ ok: true, text: mode === 'replace' ? t('bk.restored') : t('bk.merged') });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof BackupError && e.code === 'passphrase-required' ? t('bk.needPass') : errorText(e, ledger) });
    }
  };

  return (
    <div className="card" id="backup">
      <h2>{t('bk.title')}</h2>
      <p className="muted small">{t('bk.help')}</p>
      <label>
        {t('bk.pass')}
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
      </label>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button className="btn primary" onClick={() => void doExport()}>{t('bk.export')}</button>
      </div>
      <label>
        {t('bk.format')}
        <select value={format} onChange={(e) => setFormat(e.target.value as TxFormat)}>
          {TX_FORMATS.map((f) => <option key={f} value={f}>{t(`bk.f.${f}`)}</option>)}
        </select>
      </label>
      <button className="btn" style={{ marginBottom: 14 }} onClick={() => void doTransactions()}>{t('bk.exportTx')}</button>
      <FileButton ref={file} label={t('bk.file')} accept=".quattrino,.json,application/json" showName />
      <div className="seg" role="group" aria-label={t('bk.mode')}>
        <button aria-pressed={mode === 'merge'} onClick={() => setMode('merge')}>{t('bk.merge')}</button>
        <button aria-pressed={mode === 'replace'} onClick={() => setMode('replace')}>{t('bk.replace')}</button>
      </div>
      <button className="btn" onClick={() => void doImport()}>{t('bk.restoreBtn')}</button>
      {msg && <p className={msg.ok ? 'small' : 'error'} role="status">{msg.text}</p>}
    </div>
  );
}

/** Vero se il sito ha l'accesso con email e password (e quindi la sessione basta per sincronizzare). */
function useSiteLogin(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch('/__auth/status', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => (r.ok && (r.headers.get('Content-Type') ?? '').includes('json') ? r.json() : null))
      .then((j: { enabled?: boolean } | null) => alive && setEnabled(j?.enabled === true))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}

/** Uscita dall'account del sito (visibile solo se l'hosting ha l'accesso con email e password). */
function AccountPanel({ ledger, sync }: { ledger: Ledger; sync: SyncUi }) {
  const t = useT(ledger);
  const enabled = useSiteLogin();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!enabled) return null;
  const logout = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch('/__auth/logout', { method: 'POST', credentials: 'same-origin' });
      if (!r.ok) throw new Error('logout');
      await sync.syncNow();
      await sync.disconnect();
      await ledger.flush();
      window.location.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <h2>{t('acc.title')}</h2>
      <p className="muted small">{t('acc.intro')}</p>
      {failed && <p className="error" role="alert">{t('acc.fail')}</p>}
      <div className="row wrap">
        <button className="btn" type="button" disabled={busy} onClick={() => void logout()}>{t('acc.logout')}</button>
      </div>
    </div>
  );
}

export const MIN_LOCK_PASS = 10;

function SecurityPanel({ ledger, secure, sync }: { ledger: Ledger; secure: SecureStorage; sync: SyncUi }) {
  const t = useT(ledger);
  const [on, setOn] = useState(secure.enabled);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = async (e: FormEvent) => {
    e.preventDefault();
    if (p1.length < MIN_LOCK_PASS) return setMsg({ ok: false, text: t('sec.short') });
    if (p1 !== p2) return setMsg({ ok: false, text: t('sec.mismatch') });
    setBusy(true);
    try {
      await ledger.flush();
      await secure.enable(p1, ledger.getState());
      await sync.forgetKey();
      setMsg({ ok: true, text: on ? t('sec.changed') : t('sec.done') });
      setOn(true);
      setP1('');
      setP2('');
    } catch {
      setMsg({ ok: false, text: t('sec.fail') });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirmAction(t('sec.disable') + '?'))) return;
    setBusy(true);
    try {
      await ledger.flush();
      await secure.disable(ledger.getState());
      setOn(false);
      setMsg({ ok: true, text: t('sec.removed') });
    } catch {
      setMsg({ ok: false, text: t('sec.fail') });
    } finally {
      setBusy(false);
    }
  };
  const lockNow = () => void ledger.flush().then(() => window.location.reload());

  return (
    <div className="card">
      <h2>{t('sec.title')}</h2>
      <p className="muted small">{t('sec.intro')}</p>
      <p role="status"><strong>{on ? t('sec.stateOn') : t('sec.stateOff')}</strong></p>
      <form onSubmit={apply} noValidate>
        <label>
          {t('sec.pass')}
          <input type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" />
        </label>
        <label>
          {t('sec.pass2')}
          <input type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
        </label>
        <p className="muted small">{t('sec.warn')}</p>
        {msg && <p className={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <div className="row wrap">
          <button className="btn primary" type="submit" disabled={busy}>{on ? t('sec.change') : t('sec.enable')}</button>
          {on && <button className="btn" type="button" disabled={busy} onClick={lockNow}>{t('sec.lockNow')}</button>}
          {on && <button className="btn danger" type="button" disabled={busy} onClick={() => void remove()}>{t('sec.disable')}</button>}
        </div>
      </form>
      {on && <p className="muted small">{t('sec.auto')}</p>}
    </div>
  );
}

export type Section = 'general' | 'accounts' | 'categories' | 'sync' | 'data' | 'security' | 'about';
const GROUPS: { title: Key; items: { id: Section; icon: IconName }[] }[] = [
  { title: 'se.g.money', items: [{ id: 'accounts', icon: 'wallet' }, { id: 'categories', icon: 'tag' }] },
  { title: 'se.g.data', items: [{ id: 'sync', icon: 'cloud' }, { id: 'data', icon: 'package' }, { id: 'security', icon: 'shield-check' }] },
  { title: 'se.g.app', items: [{ id: 'general', icon: 'settings' }, { id: 'about', icon: 'ellipsis' }] },
];

function GeneralPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [error, setError] = useState('');
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const update = (patch: { currency?: string; locale?: string }) => {
    try {
      ledger.updateSettings(patch);
      setError('');
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };
  return (
    <div className="card">
        <h2>{t('se.language')}</h2>
        <label>
          {t('se.languageHelp')}
          <select value={langOf(ledger.settings.locale)} onChange={(e) => update({ locale: LANGUAGES.find((l) => l.lang === e.target.value)!.locale })}>
            {LANGUAGES.map((l) => <option key={l.lang} value={l.lang}>{l.label}</option>)}
          </select>
        </label>
        <h2 style={{ marginTop: 14 }}>{t('set.theme')}</h2>
        <div className="seg" role="radiogroup" aria-label={t('set.theme')}>
          {(['dark', 'light', 'auto'] as const).map((th) => (
            <button key={th} type="button" role="radio" aria-checked={theme === th} aria-pressed={theme === th} onClick={() => { setThemeState(th); setTheme(th); }}>{t(`theme.${th}`)}</button>
          ))}
        </div>
        <h2 style={{ marginTop: 14 }}>{t('se.currency')}</h2>
        <label>
          {t('se.currencyHelp')}
          <select value={ledger.settings.currency} onChange={(e) => update({ currency: e.target.value })}>
            {['EUR', 'USD', 'GBP', 'CHF'].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
  );
}

function AboutPanel({ ledger, onTutorial }: { ledger: Ledger; onTutorial?: () => void }) {
  const t = useT(ledger);
  return (
    <>
      <div className="card">
        <h2>{t('an.title')}</h2>
        <p>{t('an.text')}</p>
        <p><a href="https://github.com/marcogiannini/quattrino#quattrino-per-android" target="_blank" rel="noopener noreferrer">{t('an.link')}</a></p>
      </div>
      <div className="card">
        <h2>{t('about.title')}</h2>
        <p>{t('about.text')}</p>
        <p>{t('about.mail')} <a href="mailto:info@marcosbox.com">info@marcosbox.com</a></p>
        <p>{t('about.blog')}: <a href="https://marcosbox.com" target="_blank" rel="noopener noreferrer">marcosbox.com</a></p>
      </div>
      <div className="card">
        <h2>{t('kofi.title')}</h2>
        <p>{t('kofi.text')}</p>
        <p><a href="https://ko-fi.com/marcosbox" target="_blank" rel="noopener noreferrer">{t('kofi.link')}</a></p>
      </div>
      {onTutorial && <button type="button" className="btn" onClick={onTutorial}>{t('tut.again')}</button>}
      <p className="muted small">{t('se.footer', { version: __APP_VERSION__, id: ledger.deviceId })}</p>
    </>
  );
}

/** Un menu di sezioni; `section` null = il menu. */
export function SettingsScreen({ ledger, sync, secure, onTutorial, section, onSection }: {
  ledger: Ledger;
  sync: SyncUi;
  secure?: SecureStorage;
  onTutorial?: () => void;
  section: Section | null;
  onSection: (s: Section | null) => void;
}) {
  const t = useT(ledger);
  if (section === null) {
    return (
      <>
        <h1>{t('se.title')}</h1>
        {GROUPS.map((g) => (
        <section key={g.title} aria-label={t(g.title)}>
        <h2 className="grouptitle">{t(g.title)}</h2>
        <ul className="list card menu">
          {g.items.filter((s) => s.id !== 'security' || secure).map((s) => (
            <li key={s.id}>
              <button className="rowbtn" onClick={() => onSection(s.id)}>
                <span className="dot" aria-hidden="true"><Icon name={s.icon} size={20} /></span>
                <span className="rowmain">
                  <strong>{t(`se.s.${s.id}`)}</strong>
                  <span className="muted small">{t(`se.d.${s.id}`)}</span>
                </span>
                <Icon name="chevron-right" size={20} />
              </button>
            </li>
          ))}
        </ul>
        </section>
        ))}
      </>
    );
  }
  return (
    <>
      <div className="row backrow">
        <button className="iconbtn plain" aria-label={t('common.back')} onClick={() => onSection(null)}><Icon name="chevron-left" size={20} /></button>
        <h1>{t(`se.s.${section}`)}</h1>
      </div>
      {section === 'general' && <GeneralPanel ledger={ledger} />}
      {section === 'accounts' && <><AccountsPanel ledger={ledger} /><PeoplePanel ledger={ledger} /></>}
      {section === 'categories' && <><RecurringPanel ledger={ledger} /><Categories ledger={ledger} /></>}
      {section === 'sync' && <><SyncPanel ledger={ledger} sync={sync} /><HistoryPanel ledger={ledger} sync={sync} /><AccountPanel ledger={ledger} sync={sync} /></>}
      {section === 'data' && <><BackupPanel ledger={ledger} /><ImportPanel ledger={ledger} /><DuplicatesPanel ledger={ledger} /><ScanPanel ledger={ledger} /></>}
      {section === 'security' && secure && <SecurityPanel ledger={ledger} secure={secure} sync={sync} />}
      {section === 'about' && <AboutPanel ledger={ledger} onTutorial={onTutorial} />}
    </>
  );
}
