import { useState } from 'react';
import type { Ledger } from '../core/ledger';
import { Icon, useT } from './common';
import { scanSupported } from '../scan/scanner';
import type { IconName } from './icons';

const KEY = 'quattrino.tutorial';
/** '1' = visto prima che esistessero le persone, '2' = prima della lettura degli scontrini. */
const SEEN = '3';

/** Da mostrare al primo avvio: mai visto e nessun movimento. */
export function tutorialWanted(ledger: Ledger): boolean {
  try {
    return localStorage.getItem(KEY) === null && ledger.transactions().length === 0;
  } catch {
    return false;
  }
}

export type NewsId = 'scan' | 'people';

/** Le schede di novità che chi usava già l'app non ha ancora visto: una alla volta, una volta sola. */
export function newsWanted(ledger: Ledger): NewsId[] {
  try {
    const seen = localStorage.getItem(KEY);
    if (seen === SEEN || tutorialWanted(ledger)) return [];
    const list: NewsId[] = seen === '2' ? ['scan'] : ['scan', 'people'];
    return list.filter((id) => id !== 'scan' || scanSupported());
  } catch {
    return [];
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(KEY, SEEN);
  } catch {
    // Senza memoria del browser il tutorial ricompare: non è un errore.
  }
}

const SLIDES: { icon: IconName; n: 1 | 2 | 3 | 4 | 5 | 6 }[] = [
  { icon: 'house', n: 1 },
  { icon: 'plus', n: 2 },
  { icon: 'receipt-euro', n: 6 },
  { icon: 'chart-column', n: 3 },
  { icon: 'users', n: 5 },
  { icon: 'cloud', n: 4 },
];

/** Una sola scheda di novità, per chi ha già l'app. */
export function News({ ledger, news, onClose, onOpen }: { ledger: Ledger; news: NewsId; onClose: () => void; onOpen: () => void }) {
  const t = useT(ledger);
  const scan = news === 'scan';
  const done = (next: () => void) => () => {
    markSeen();
    next();
  };
  return (
    <div className="backdrop">
      <div className="sheet tutorial" role="dialog" aria-modal="true" aria-label={t('tut.news')}>
        <Icon name={scan ? 'receipt-euro' : 'users'} size={64} />
        <h2>{t(scan ? 'tut.title6' : 'tut.title5')}</h2>
        <p>{t(scan ? 'tut.text6' : 'tut.text5')}</p>
        <p className="muted small">{t('tut.news')}</p>
        <div className="row between">
          <button type="button" className="btn" onClick={done(onClose)}>{t('tut.later')}</button>
          <button type="button" className="btn primary" onClick={done(onOpen)}>{t(scan ? 'tut.tryScan' : 'tut.openPeople')}</button>
        </div>
      </div>
    </div>
  );
}

export function Tutorial({ ledger, onClose }: { ledger: Ledger; onClose: () => void }) {
  const t = useT(ledger);
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;
  const done = () => {
    markSeen();
    onClose();
  };
  const { icon, n } = SLIDES[i]!;
  return (
    <div className="backdrop">
      <div className="sheet tutorial" role="dialog" aria-modal="true" aria-label={t('tut.label')}>
        <Icon name={icon} size={64} />
        <h2 aria-live="polite">{t(`tut.title${n}`)}</h2>
        <p>{t(`tut.text${n}`)}</p>
        <p className="muted small">{i + 1} / {SLIDES.length}</p>
        <div className="row between">
          <button type="button" className="btn" onClick={i === 0 ? done : () => setI(i - 1)}>{t(i === 0 ? 'tut.skip' : 'tut.back')}</button>
          <button type="button" className="btn primary" onClick={last ? done : () => setI(i + 1)}>{t(last ? 'tut.start' : 'tut.next')}</button>
        </div>
      </div>
    </div>
  );
}
