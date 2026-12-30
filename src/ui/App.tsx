import { useEffect, useState, useSyncExternalStore } from 'react';
import { monthOf, todayISO } from '../core/dates';
import type { Ledger } from '../core/ledger';
import type { Transaction, Transfer } from '../core/types';
import type { Key } from '../i18n';
import { Icon, useT } from './common';
import type { IconName } from './icons';
import { BudgetScreen } from './screens/Budget';
import { Overview } from './screens/Overview';
import type { SecureStorage } from '../storage/secureStorage';
import { SettingsScreen, type Section } from './screens/Settings';
import { StatsScreen } from './screens/Stats';
import { TransactionsScreen } from './screens/Transactions';
import { TransactionSheet } from './TransactionSheet';
import { BillSplit, type BillDraft } from './BillSplit';
import { useSync } from './useSync';
import { useNewVersion } from './useNewVersion';
import { News, Tutorial, newsWanted, tutorialWanted } from './Tutorial';

type Tab = 'home' | 'tx' | 'stats' | 'budget' | 'settings';
const TABS: { id: Tab; key: Key; icon: IconName }[] = [
  { id: 'home', key: 'nav.home', icon: 'house' },
  { id: 'tx', key: 'nav.tx', icon: 'receipt-euro' },
  { id: 'stats', key: 'nav.stats', icon: 'chart-column' },
  { id: 'budget', key: 'nav.budget', icon: 'target' },
  { id: 'settings', key: 'nav.settings', icon: 'settings' },
];

/** Crea i movimenti delle ricorrenze scadute: all'avvio, dopo ogni modifica/sincronizzazione e al cambio di giorno. */
function useRecurring(ledger: Ledger, rev: number): void {
  useEffect(() => {
    ledger.generateRecurring(todayISO());
  }, [ledger, rev]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') ledger.generateRecurring(todayISO());
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => ledger.generateRecurring(todayISO()), 60 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [ledger]);
}

const AUTO_LOCK_MS = 5 * 60 * 1000;
/** Con il blocco attivo, se l'app resta in secondo piano per 5 minuti si ricarica: la chiave sparisce dalla memoria. */
function useAutoLock(ledger: Ledger, secure: SecureStorage | undefined): void {
  useEffect(() => {
    if (!secure) return;
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const away = Date.now() - hiddenAt;
        hiddenAt = null;
        if (secure.enabled && away >= AUTO_LOCK_MS) void ledger.flush().then(() => window.location.reload());
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [ledger, secure]);
}

export function App({ ledger, secure }: { ledger: Ledger; secure?: SecureStorage }) {
  const rev = useSyncExternalStore(ledger.subscribe, () => ledger.revision, () => ledger.revision);
  const t = useT(ledger);
  const sync = useSync(ledger, secure);
  const newVersion = useNewVersion();
  useRecurring(ledger, rev);
  useAutoLock(ledger, secure);
  const [tab, setTab] = useState<Tab>('home');
  const [section, setSection] = useState<Section | null>(null);
  const [month, setMonth] = useState(() => monthOf(todayISO()));
  const [sheet, setSheet] = useState<{ tx?: Transaction; transfer?: Transfer; draft?: BillDraft; copy?: Transaction } | null>(null);
  const [bill, setBill] = useState(false);
  const [tutorial, setTutorial] = useState(() => tutorialWanted(ledger));
  const [news, setNews] = useState(() => newsWanted(ledger));
  const [toast, setToast] = useState<{ msg: string; undo: () => void } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.documentElement.lang = ledger.settings.locale.slice(0, 2);
  }, [ledger.settings.locale]);

  // Scorciatoia sull'icona dell'app (manifest): apre subito un nuovo movimento.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('new') && !url.searchParams.has('split')) return;
    if (url.searchParams.has('split')) setBill(true);
    else setSheet({});
    url.searchParams.delete('new');
    url.searchParams.delete('split');
    window.history.replaceState(null, '', url);
  }, []);

  // Scorciatoia da tastiera: "n" apre un nuovo movimento (se non si sta già scrivendo da qualche parte).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== 'n' || e.ctrlKey || e.metaKey || e.altKey || sheet || bill) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      e.preventDefault();
      setSheet({});
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, bill]);

  // Ogni pagina si apre dall'inizio.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, section]);
  const openSettings = (s: Section | null) => {
    setSection(s);
    setTab('settings');
  };

  const edit = (tx: Transaction) => setSheet({ tx });
  const editTransfer = (transfer: Transfer) => setSheet({ transfer });
  const syncLabel =
    sync.status === 'off'
      ? t('app.sync.stopped')
      : sync.status === 'offline'
        ? t('app.sync.offline')
        : sync.status === 'syncing'
          ? t('app.sync.syncing')
          : sync.status === 'idle'
            ? `${t(sync.direct ? 'app.sync.saved' : 'app.sync.idle')}${sync.lastAt ? ` · ${new Date(sync.lastAt).toLocaleTimeString(ledger.settings.locale, { hour: '2-digit', minute: '2-digit' })}` : ''}`
            : t('app.sync.check');

  return (
    <div className="app">
      <main data-tab={tab}>
        {ledger.saveError != null && (
          <p className="error" role="alert">
            {t('app.saveError')}
          </p>
        )}
        {newVersion && (
          <div className="notice" role="status">
            <span>{t('app.newVersion', { v: newVersion })}</span>
            <button className="btn sm primary" onClick={() => void ledger.flush().then(() => window.location.reload())}>{t('app.reload')}</button>
          </div>
        )}
        {(sync.status !== 'off' || (sync.wasEnabled && !sync.direct)) && (
          <p className="syncline small">
            <button type="button" onClick={() => openSettings('sync')}>
              <Icon name="cloud" size={14} /> {syncLabel}
            </button>
          </p>
        )}
        {tab === 'home' && sync.status === 'off' && !sync.direct && ledger.transactions().length === 0 && (
          <div className="notice">
            <span>{t('app.otherDevice')}</span>
            <button className="btn sm primary" onClick={() => openSettings('sync')}>{t('app.otherDeviceGo')}</button>
          </div>
        )}
        {tab === 'home' && (
          <Overview ledger={ledger} month={month} onMonth={setMonth} onEdit={edit} onTransfer={editTransfer} onOpenBill={() => setBill(true)} onOpenBudget={() => setTab('budget')} onOpenTransactions={() => setTab('tx')}
            onOpenBackup={() => openSettings('data')}
            onOpenAccounts={() => openSettings('accounts')}
            onNew={() => setSheet({})}
            onQuickAdded={(id) => setToast({ msg: t('app.added'), undo: () => ledger.deleteTransaction(id) })}
          />
        )}
        {tab === 'tx' && <TransactionsScreen ledger={ledger} month={month} onMonth={setMonth} onEdit={edit} onTransfer={editTransfer} />}
        {tab === 'stats' && <StatsScreen ledger={ledger} month={month} onMonth={setMonth} />}
        {tab === 'budget' && <BudgetScreen ledger={ledger} month={month} onMonth={setMonth} />}
        {tab === 'settings' && <SettingsScreen ledger={ledger} sync={sync} secure={secure} onTutorial={() => setTutorial(true)} section={section} onSection={setSection} />}
      </main>

      <button className="fab" aria-label={t('app.add')} onClick={() => setSheet({})}><Icon name="plus" size={28} strokeWidth={2.5} /></button>

      <nav className="nav" aria-label={t('nav.label')}>
        <div className="brand" aria-hidden="true">Quattrino</div>
        <button className="navadd" onClick={() => setSheet({})}>
          <Icon name="plus" size={20} strokeWidth={2.5} />
          {t('app.add')}
        </button>
        {TABS.map((x) => (
          <button key={x.id} aria-current={tab === x.id ? 'page' : undefined} onClick={() => (x.id === 'settings' ? openSettings(null) : setTab(x.id))}>
            <Icon name={x.icon} size={24} />
            {t(x.key)}
          </button>
        ))}
      </nav>

      {tutorial && !sheet && <Tutorial ledger={ledger} onClose={() => { setTutorial(false); setNews([]); }} />}

      {news[0] && !tutorial && !sheet && !bill && (
        <News
          key={news[0]}
          ledger={ledger}
          news={news[0]}
          onClose={() => setNews(news.slice(1))}
          onOpen={() => {
            setNews(news.slice(1));
            if (news[0] === 'scan') return setSheet({});
            openSettings('accounts');
            setTimeout(() => document.getElementById('people')?.scrollIntoView({ block: 'start' }), 50);
          }}
        />
      )}
      {bill && (
        <BillSplit
          ledger={ledger}
          keepLocal={!secure?.enabled}
          onClose={() => setBill(false)}
          onRecord={(draft) => {
            setBill(false);
            setSheet({ draft });
          }}
        />
      )}
      {sheet && (
        <TransactionSheet
          key={sheet.copy ? 'copy' : 'sheet'}
          ledger={ledger}
          tx={sheet.tx}
          transfer={sheet.transfer}
          draft={sheet.draft}
          copy={sheet.copy}
          onDuplicate={(copy) => setSheet({ copy })}
          direct={sync.direct}
          keepLocal={!secure?.enabled}
          onClose={() => setSheet(null)}
          onDeleted={(undo) => setToast({ msg: t('app.deleted'), undo })}
          onOpenAccounts={() => {
            setSheet(null);
            openSettings('accounts');
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast.msg}
          <button
            onClick={() => {
              toast.undo();
              setToast(null);
            }}
          >
            {t('common.undo')}
          </button>
        </div>
      )}
    </div>
  );
}
