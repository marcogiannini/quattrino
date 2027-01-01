import { useEffect, useRef, useState } from 'react';
import { todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import { deleteModel, downloadModel, modelReady } from '../scan/model';
import type { Receipt } from '../scan/parse';
import { keepEngine, scanPhoto, scanSupported } from '../scan/scanner';
import { compressImage, saveReceipt } from '../storage/receipts';
import { useT } from './common';

/** "BAR LA FENICE" → "Bar La Fenice"; un nome già in minuscolo resta com'è. */
export function shopName(s: string, locale: string): string {
  const clean = s.trim().slice(0, 60);
  if (/\p{Ll}/u.test(clean)) return clean;
  return clean.toLocaleLowerCase(locale).split(/ +/).map((w) => w.charAt(0).toLocaleUpperCase(locale) + w.slice(1)).join(' ');
}

/** Se il modello è già nel browser; nullo finché non si sa. */
function useModel(): [boolean | null, (ready: boolean) => void] {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void modelReady().then((r) => alive && setReady(r));
    return () => {
      alive = false;
    };
  }, []);
  return [ready, setReady];
}

/** Su telefoni e tablet si può scattare; su un computer si sceglie un file. */
const canShoot = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Avanzamento da 0 a 1: la luce che scorre dice che si sta lavorando anche quando la barra è ferma. */
function Bar({ done, label }: { done: number; label: string }) {
  const pct = Math.floor(done * 100);
  return (
    <div className="track working" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Il pulsante "Leggi scontrino" di un nuovo movimento: la prima volta propone di scaricare il modello,
 * poi fa scattare o scegliere una foto, la allega (dove il server può conservarla) e la legge.
 */
export function ScanField({ ledger, keepLocal, onStart, onPhoto, onBusy, onResult }: {
  ledger: Ledger;
  keepLocal: boolean;
  onStart: () => void;
  onPhoto: ((id: string) => void) | undefined;
  onBusy: (busy: boolean) => void;
  onResult: (r: Receipt) => void;
}) {
  const t = useT(ledger);
  const [ready, setReady] = useModel();
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const shoot = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLInputElement>(null);
  // Chiudendo la scheda si ferma ciò che è in corso.
  useEffect(() => () => abort.current?.abort(), []);

  // Dopo un aggiornamento dell'app il motore può avere un indirizzo nuovo: se c'è rete, si riprende.
  useEffect(() => {
    if (open && ready && navigator.onLine) void keepEngine().catch(() => undefined);
  }, [open, ready]);

  const download = async () => {
    const stop = (abort.current = new AbortController());
    setError('');
    setProgress(0);
    try {
      await downloadModel((n) => !stop.signal.aborted && setProgress(n), stop.signal);
      await keepEngine();
      if (stop.signal.aborted) return;
      setReady(true);
    } catch {
      if (!stop.signal.aborted) setError(t('sc.dlFail'));
    } finally {
      setProgress(null);
    }
  };

  const read = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const stop = (abort.current = new AbortController());
    setError('');
    setOpen(false);
    setReading(0);
    onStart();
    try {
      if (onPhoto) {
        onBusy(true);
        // La foto non salvata non impedisce la lettura: si può allegare dopo.
        const id = await compressImage(file).then((d) => saveReceipt(d, keepLocal)).catch(() => null);
        onBusy(false);
        if (id && !stop.signal.aborted) onPhoto(id);
      }
      const r = await scanPhoto(file, todayISO(), stop.signal, (n) => !stop.signal.aborted && setReading(n));
      if (stop.signal.aborted) return;
      if (r) onResult(r);
      else setError(t('sc.fail'));
    } catch {
      if (!stop.signal.aborted) setError(t('sc.fail'));
    } finally {
      setReading(null);
    }
  };

  if (reading !== null) {
    return (
      <div className="field scan">
        <p className="muted" role="status">{t('sc.busy')}</p>
        <Bar done={reading} label={t('sc.busy')} />
        <button type="button" className="btn sm" onClick={() => abort.current?.abort()}>{t('sc.stop')}</button>
      </div>
    );
  }
  return (
    <div className="field scan">
      <button type="button" className="btn full" aria-expanded={open} onClick={() => { setOpen(!open); setError(''); }}>{t('sc.read')}</button>
      {!open ? (
        <p className="muted small">{t('sc.help')}</p>
      ) : progress !== null ? (
        <>
          <p className="muted" role="status">{t('sc.loading', { n: Math.floor(progress * 100) })}</p>
          <Bar done={progress} label={t('sc.model')} />
          <button type="button" className="btn sm" onClick={() => abort.current?.abort()}>{t('common.cancel')}</button>
        </>
      ) : ready === false ? (
        <>
          <p className="ask">{t('sc.ask')}</p>
          <div className="row">
            <button type="button" className="btn sm primary" onClick={() => void download()}>{t('sc.get')}</button>
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>{t('sc.later')}</button>
          </div>
        </>
      ) : ready ? (
        <div className="row">
          {canShoot() && <button type="button" className="btn sm primary grow" onClick={() => shoot.current?.click()}>{t('sc.shoot')}</button>}
          <button type="button" className={`btn sm grow${canShoot() ? '' : ' primary'}`} onClick={() => choose.current?.click()}>{t('sc.choose')}</button>
        </div>
      ) : null}
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void read(e.target)} />
      <input ref={choose} type="file" accept="image/*" hidden data-scan="" onChange={(e) => void read(e.target)} />
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** Nelle impostazioni: dove sta il modello e come liberare lo spazio. */
export function ScanPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [ready, setReady] = useModel();
  if (!scanSupported()) return null;
  return (
    <div className="card">
      <h2>{t('sc.model')}</h2>
      <p className="muted small">{t(ready ? 'sc.modelOn' : 'sc.modelOff')}</p>
      {ready && <button type="button" className="btn sm danger" onClick={() => void deleteModel().then(() => setReady(false))}>{t('sc.modelDelete')}</button>}
    </div>
  );
}
