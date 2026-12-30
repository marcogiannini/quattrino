import { useEffect, useState } from 'react';
import type { Ledger } from '../core/ledger';
import { compressImage, loadReceipt, saveReceipt } from '../storage/receipts';
import { FileButton, useT } from './common';

/** Foto dello scontrino di un movimento. */
export function ReceiptField({ ledger, id, keepLocal, onChange, onBusy }: {
  ledger: Ledger;
  id: string | undefined;
  keepLocal: boolean;
  onChange: (id: string | undefined) => void;
  onBusy: (busy: boolean) => void;
}) {
  const t = useT(ledger);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    onBusy(true);
    try {
      onChange(await saveReceipt(await compressImage(file), keepLocal));
      setUrl(null);
    } catch {
      setError(t('rx.fail'));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };
  const show = async () => {
    if (url) return setUrl(null);
    setError('');
    const data = await loadReceipt(id!, keepLocal).catch(() => null);
    if (!data) return setError(t('rx.missing'));
    setUrl(URL.createObjectURL(new Blob([data as BlobPart], { type: 'image/jpeg' })));
  };

  return (
    <div className="field">
      <span className="field-label">{t('rx.label')}</span>
      <div className="row wrap">
        {id && <button type="button" className="btn sm" onClick={() => void show()}>{url ? t('rx.hide') : t('rx.show')}</button>}
        {id && <button type="button" className="btn sm" onClick={() => { onChange(undefined); setUrl(null); }}>{t('rx.remove')}</button>}
        {!id && <FileButton label={t('rx.add')} accept="image/*" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />}
      </div>
      {busy && <p className="muted small" role="status">{t('rx.busy')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {url && <img className="receipt-img" src={url} alt={t('rx.label')} />}
    </div>
  );
}
