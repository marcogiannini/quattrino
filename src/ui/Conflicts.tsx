import { dateLabel } from '../core/dates';
import type { Ledger } from '../core/ledger';
import type { AnyRecord, ConflictEntry } from '../core/types';
import { categoryName, type TFn } from '../i18n';
import { money, useT } from './common';
import { paymentName } from './pickers';
import { personName } from './People';

/** Campi leggibili di un record, per confrontare le due versioni di un conflitto. */
function describe(ledger: Ledger, t: TFn, record: AnyRecord): [string, string][] {
  const r = record as unknown as Record<string, unknown>;
  const lc = ledger.settings.locale;
  const out: [string, string][] = [];
  const add = (key: string, value: string) => value && out.push([key, value]);
  if (r.deleted) add('deleted', t('sy.deleted'));
  for (const key of ['date', 'startDate', 'dueDate', 'since'] as const) if (typeof r[key] === 'string') add(key, dateLabel(r[key] as string, lc));
  if (typeof r.name === 'string') add('name', r.name);
  for (const key of ['amountCents', 'targetCents', 'savedCents', 'openingCents'] as const) if (typeof r[key] === 'number') add(key, money(ledger, r[key] as number));
  if (typeof r.categoryId === 'string') add('categoryId', categoryName(t, ledger.category(r.categoryId)));
  if (typeof r.note === 'string') add('note', r.note);
  if (typeof r.payment === 'string') add('payment', paymentName(t, r.payment as Parameters<typeof paymentName>[1]));
  if (typeof r.accountId === 'string') add('accountId', ledger.account(r.accountId)?.name ?? '');
  if (typeof r.personId === 'string') add('personId', personName(ledger, t, r.personId));
  if (r.receiptId) add('receiptId', t('rx.label'));
  if (r.archived) add('archived', t('sy.archived'));
  return out;
}

function Version({ label, fields, other }: { label: string; fields: [string, string][]; other: [string, string][] }) {
  const theirs = new Map(other);
  return (
    <p className="small version">
      <span className="muted">{label}: </span>
      {fields.map(([key, value], i) => (
        <span key={key}>
          {i > 0 && ' · '}
          {theirs.get(key) === value ? value : <mark>{value}</mark>}
        </span>
      ))}
    </p>
  );
}

export function Conflicts({ ledger, log }: { ledger: Ledger; log: readonly ConflictEntry[] }) {
  const t = useT(ledger);
  if (!log.length) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <h3>{t('sy.conflicts')}</h3>
      <p className="muted small">{t('sy.conflictsHelp')}</p>
      <button type="button" className="btn" onClick={() => ledger.dismissAllConflicts()}>{t('sy.ignoreAll')}</button>
      <ul className="list">
        {log.map((c, i) => {
          const kept = describe(ledger, t, c.winner === 'local' ? c.local : c.remote);
          const lost = describe(ledger, t, c.winner === 'local' ? c.remote : c.local);
          return (
            <li key={`${c.table}-${c.id}-${c.detectedAt}`} className="conflict">
              <strong className="small">{t(`sy.t.${c.table}`)} · {t(`sy.won.${c.winner}`)}</strong>
              <Version label={t('sy.kept')} fields={kept} other={lost} />
              <Version label={t('sy.discarded')} fields={lost} other={kept} />
              <span className="actions">
                <button className="btn sm" onClick={() => ledger.restoreConflict(i)}>{t('sy.restoreOther')}</button>
                <button className="btn sm" onClick={() => ledger.dismissConflict(i)}>{t('sy.ignore')}</button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
