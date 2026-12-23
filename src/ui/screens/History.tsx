import { useState } from 'react';
import { dateLabel } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import type { Snapshot } from '../../core/types';
import { errorText, useT } from '../common';
import { confirmAction } from '../files';
import type { SyncUi } from '../useSync';

/** Stato precedente all'ultimo ripristino: resta annullabile anche cambiando scheda, finché l'app è aperta. */
let lastBefore: Snapshot | null = null;

/** Copie giornaliere del server personale, con ripristino. */
export function HistoryPanel({ ledger, sync }: { ledger: Ledger; sync: SyncUi }) {
  const t = useT(ledger);
  const [copies, setCopies] = useState<{ day: string; name: string }[] | null>(null);
  const [before, setState] = useState<Snapshot | null>(lastBefore);
  const setBefore = (v: Snapshot | null) => {
    lastBefore = v;
    setState(v);
  };
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (sync.status === 'off' || (sync.provider !== 'server' && !sync.direct)) return null;

  const label = (day: string) => dateLabel(day, ledger.settings.locale);
  const guarded = async (run: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await run();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    } finally {
      setBusy(false);
    }
  };
  const restore = (day: string, name: string) =>
    guarded(async () => {
      const snap = await sync.readCopy(day, name);
      const n = Object.values(snap.transactions).filter((x) => !x.deleted).length;
      if (!(await confirmAction(t('hi.confirm', { date: label(day), n })))) return;
      const current = ledger.getSnapshot();
      ledger.replaceAll(snap);
      setBefore(current);
      setMsg({ ok: true, text: t('hi.done') });
    });

  return (
    <div className="card">
      <h2>{t('hi.title')}</h2>
      <p className="muted small">{t('hi.help')}</p>
      <button className="btn" type="button" disabled={busy} onClick={() => void guarded(async () => setCopies(await sync.listCopies()))}>{t('hi.show')}</button>
      {copies && copies.length === 0 && <p className="muted small">{t('hi.empty')}</p>}
      {copies && copies.length > 0 && (
        <ul className="list">
          {copies.map((c) => (
            <li key={`${c.day}-${c.name}`}>
              <span className="grow small">{t('hi.item', { date: label(c.day), id: c.name.slice(5, 13) })}</span>
              <button className="btn sm" type="button" disabled={busy} onClick={() => void restore(c.day, c.name)}>{t('hi.restore')}</button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className={msg.ok ? 'small' : 'error'} role="status">{msg.text}</p>}
      {before && (
        <button className="btn" type="button" onClick={() => { ledger.replaceAll(before); setBefore(null); setMsg(null); }}>{t('hi.undo')}</button>
      )}
    </div>
  );
}
