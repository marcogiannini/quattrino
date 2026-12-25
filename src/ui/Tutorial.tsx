import { useState } from 'react';
import type { Ledger } from '../core/ledger';
import { Icon, useT } from './common';
import type { IconName } from './icons';

const KEY = 'quattrino.tutorial';

/** Da mostrare al primo avvio: mai visto e nessun movimento. */
export function tutorialWanted(ledger: Ledger): boolean {
  try {
    return localStorage.getItem(KEY) === null && ledger.transactions().length === 0;
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Senza memoria del browser il tutorial ricompare: non è un errore.
  }
}

const SLIDES: IconName[] = ['house', 'plus', 'chart-column', 'cloud'];

export function Tutorial({ ledger, onClose }: { ledger: Ledger; onClose: () => void }) {
  const t = useT(ledger);
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;
  const done = () => {
    markSeen();
    onClose();
  };
  const n = (i + 1) as 1 | 2 | 3 | 4;
  return (
    <div className="backdrop">
      <div className="sheet tutorial" role="dialog" aria-modal="true" aria-label={t('tut.label')}>
        <Icon name={SLIDES[i]!} size={48} />
        <h2 aria-live="polite">{t(`tut.title${n}`)}</h2>
        <p>{t(`tut.text${n}`)}</p>
        <p className="muted small">{n} / {SLIDES.length}</p>
        <div className="row between">
          <button type="button" className="btn" onClick={i === 0 ? done : () => setI(i - 1)}>{t(i === 0 ? 'tut.skip' : 'tut.back')}</button>
          <button type="button" className="btn primary" onClick={last ? done : () => setI(i + 1)}>{t(last ? 'tut.start' : 'tut.next')}</button>
        </div>
      </div>
    </div>
  );
}
