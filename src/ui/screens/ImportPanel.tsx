import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_IMPORT_BYTES, MAX_IMPORT_FILES, allUnmatched, categoriesToCreate, planFiles, planImport, type DateOrder, type ImportPlan, type UnknownCategoryPolicy } from '../../core/csvImport';
import { guessCategory } from '../../core/categoryGuess';
import { dateLabel, todayISO } from '../../core/dates';
import { parseHlc } from '../../core/hlc';
import { readImportFile, type ImportSource } from '../../core/importFile';
import { withAccountNotes } from '../../core/qifImport';
import { XlsxError } from '../../core/xlsxImport';
import type { Ledger } from '../../core/ledger';
import { builtinAliases } from '../../i18n';
import { categoryName, errorText, money, useT } from '../common';
import { confirmAction } from '../files';
import { readLastImport, writeLastImport } from '../lastImport';

/** Un file scelto, con le impostazioni che valgono solo per lui. */
interface Loaded {
  name: string;
  /** Un elemento per ogni foglio o tabella (per CSV e QIF ce n'è uno solo, senza nome). */
  sheets: ImportSource[];
  sheet: number;
  dateOrder: DateOrder;
  accountNotes: boolean;
  /** Conto scelto per ogni conto nominato nel file; '' per i file che non ne nominano. */
  accounts: ReadonlyMap<string, string>;
}

const row = { flexDirection: 'row', display: 'flex', gap: 8, alignItems: 'center' } as const;

export function ImportPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<Loaded[]>([]);
  // Abbinamenti toccati dall'utente; '' vuol dire "segui la scelta generale".
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map());
  const [unknown, setUnknown] = useState<UnknownCategoryPolicy>('create');
  const [skipDup, setSkipDup] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  /** File non letti, con il motivo: gli altri si importano lo stesso. */
  const [failed, setFailed] = useState<string[]>([]);
  const [last, setLast] = useState(readLastImport);
  const reading = useRef(0);

  const plans = useMemo(() => {
    const usable = files.filter((f) => f.sheets[f.sheet]?.data);
    const done = planFiles(
      usable.map((f) => {
        const { data, qif } = f.sheets[f.sheet]!;
        return {
          parsed: qif && f.accountNotes ? withAccountNotes(qif) : data!.csv,
          cols: data!.cols,
          dateOrder: f.dateOrder,
          accountOf: (i: number) => f.accounts.get(qif?.accounts[i] ?? '') || undefined,
        };
      }),
      ledger.categories(),
      ledger.transactions(),
      { unknownCategory: unknown, aliases: builtinAliases(), mapping: chosen, accountIds: new Set(ledger.accounts().map((a) => a.id)) },
    );
    return new Map<Loaded, ImportPlan>(usable.map((f, i) => [f, done[i]!]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, chosen, unknown, ledger.revision]);

  // I lettori sono pezzi a parte: si scaricano a riposo, così funzionano anche senza rete dopo la prima volta.
  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() => void Promise.all([import('read-excel-file/universal'), import('../../core/odf'), import('../../core/xls')]).catch(() => undefined));
  }, []);

  const load = async (f: File): Promise<Loaded | string> => {
    if (f.size > MAX_IMPORT_BYTES) return t('im.tooBig');
    try {
      const sheets = await readImportFile(new Uint8Array(await f.arrayBuffer()));
      // Si parte dal primo foglio che contiene una tabella riconoscibile.
      const sheet = sheets.findIndex((x) => x.data !== null);
      if (sheet === -1) return t('im.noColumns');
      if (sheets[sheet]!.data!.csv.rows.length === 0 && sheets.length === 1) return t('im.empty');
      const q = sheets[sheet]!.qif;
      // Se il file nomina un conto che esiste già, si propone quello.
      const byName = new Map(ledger.accounts().map((a) => [a.name.trim().toLowerCase(), a.id]));
      const accounts = new Map([...new Set(q?.accounts ?? [''])].map((a) => [a, byName.get(a.toLowerCase()) ?? '']));
      return { name: f.name, sheets, sheet, dateOrder: q?.dateOrder ?? 'dmy', accountNotes: false, accounts };
    } catch (e) {
      if (e instanceof XlsxError) return t(e.code === 'xls-old' ? 'im.xlsOld' : 'im.xlsInvalid');
      return errorText(e, ledger);
    }
  };

  const analyze = async () => {
    const turn = ++reading.current;
    setFiles([]);
    setFailed([]);
    const all = [...(input.current?.files ?? [])];
    if (all.length === 0) return setMsg({ ok: false, text: t('bk.pickFile') });
    setMsg(null);
    const picked = all.slice(0, MAX_IMPORT_FILES);
    const loaded: Loaded[] = [];
    const bad: string[] = [];
    for (const f of picked) {
      const r = await load(f);
      if (typeof r !== 'string') loaded.push(r);
      else bad.push(all.length > 1 ? `${f.name}: ${r}` : r);
    }
    // Nel frattempo l'utente può aver scelto altri file.
    if (turn !== reading.current) return;
    if (all.length > picked.length) bad.push(t('im.tooMany'));
    // Le categorie dei QIF vengono da altri programmi: si propone un abbinamento. Negli altri file decide l'utente.
    const guesses = new Map<string, string>();
    for (const f of loaded) {
      const q = f.sheets[f.sheet]!.qif;
      if (!q) continue;
      const found = planImport(q.csv, q.cols, ledger.categories(), [], { dateOrder: 'dmy', unknownCategory: 'create', aliases: builtinAliases() }).unmatched;
      for (const u of found) guesses.set(u.key, guessCategory(u.name, u.kind, ledger.categories(), builtinAliases()) ?? '');
    }
    setChosen(guesses);
    setFailed(bad);
    setFiles(loaded);
  };

  const change = (f: Loaded, patch: Partial<Loaded>) => setFiles((list) => list.map((x) => (x === f ? { ...x, ...patch } : x)));
  const clear = () => {
    setFiles([]);
    if (input.current) input.current.value = '';
  };

  const items = [...plans.values()].flatMap((p) => p.items);
  const unmatched = allUnmatched([...plans.values()]);
  const toImport = items.filter((i) => !(skipDup && i.duplicate));
  const dups = items.filter((i) => i.duplicate).length;
  const created = categoriesToCreate(toImport).length;
  const lc = ledger.settings.locale;

  const commit = () => {
    try {
      const { count, receipt } = ledger.commitImport({ items }, { skipDuplicates: skipDup });
      if (receipt) {
        writeLastImport(receipt);
        setLast(receipt);
      }
      clear();
      setFailed([]);
      setMsg({ ok: true, text: count === 0 ? t('im.nothing') : t('im.done', { n: count }) });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  const imported = useMemo(
    () => (last ? ledger.importedBy(last) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [last, ledger.revision],
  );
  const undo = async () => {
    if (!last || !imported) return;
    const text = t('im.undoConfirm', { n: imported.untouched.length }) + (imported.edited > 0 ? t('im.undoKept', { k: imported.edited }) : '');
    if (!(await confirmAction(text))) return;
    try {
      const n = ledger.undoImport(last);
      writeLastImport(null);
      setLast(null);
      setMsg({ ok: true, text: t('im.undone', { n }) });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  const summaryOf = (n: number, d: number) => t('im.count', { n }) + (skipDup && d > 0 ? t('im.summaryDup', { d }) : '');

  return (
    <div className="card">
      <h2>{t('im.title')}</h2>
      <p className="muted small">{t('im.help')} {t('im.multi')}</p>
      <label>
        {t('im.file')}
        <input ref={input} type="file" multiple accept=".csv,.txt,.xlsx,.xls,.ods,.odt,.qif,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet,application/vnd.oasis.opendocument.text" onChange={() => void analyze()} />
      </label>
      {failed.map((x) => <p key={x} className="error" role="status">{x}</p>)}
      {files.map((f, i) => (
        <FileOptions
          key={`${i}|${f.name}`}
          ledger={ledger}
          file={f}
          plan={plans.get(f)}
          heading={files.length > 1 || failed.length > 0}
          count={summaryOf}
          skipDup={skipDup}
          onChange={(patch) => change(f, patch)}
          onRemove={() => (files.length === 1 ? clear() : setFiles(files.filter((x) => x !== f)))}
        />
      ))}
      {plans.size > 0 && (
        <>
          <label>
            {t('im.unknown')}
            <select value={unknown} onChange={(e) => setUnknown(e.target.value as UnknownCategoryPolicy)}>
              <option value="create">{t('im.u.create')}</option>
              <option value="fallback">{t('im.u.fallback')}</option>
            </select>
          </label>
          <label style={row}>
            <input type="checkbox" style={{ width: 'auto' }} checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} />
            {t('im.skipDup')}
          </label>
          {unmatched.length > 0 && (
            <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
              <legend><strong>{t('im.map')}</strong></legend>
              <p className="muted small">{t('im.map.help')}</p>
              {unmatched.map((u) => (
                <label key={u.key}>
                  {u.name} ({u.count})
                  <select value={chosen.get(u.key) ?? ''} onChange={(e) => setChosen(new Map(chosen).set(u.key, e.target.value))}>
                    <option value="">{unknown === 'create' && u.name.length <= 40 ? t('im.map.create', { name: u.name }) : t('im.map.other')}</option>
                    {ledger.categories().filter((c) => !c.deleted && !c.archived && (c.kind === 'both' || c.kind === u.kind)).map((c) => (
                      <option key={c.id} value={c.id}>{categoryName(t, c)}</option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
          )}

          <p role="status">
            <strong>{t('im.summary', { n: toImport.length })}</strong>
            {skipDup && dups > 0 ? t('im.summaryDup', { d: dups }) : ''}
            {created === 1 ? t('im.summaryNew1') : created > 1 ? t('im.summaryNew', { c: created }) : ''}
          </p>
          {toImport.length > 0 && (
            <>
              <h3>{t('im.sample')}</h3>
              <ul className="list small">
                {toImport.slice(0, 5).map((i, n) => (
                  <li key={n}>
                    <span className="grow">
                      {dateLabel(i.date, lc)} · {i.categoryId ? categoryName(t, ledger.category(i.categoryId)) : `${i.newCategory} (${t('im.new')})`}
                      {i.note ? ` · ${i.note}` : ''}
                    </span>
                    <span className={`num ${i.type === 'income' ? 'inc' : 'exp'}`}>
                      {i.type === 'income' ? '+' : '−'}
                      {money(ledger, i.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
              <button className="btn primary" onClick={commit}>{t('im.confirm', { n: toImport.length })}</button>
            </>
          )}
        </>
      )}
      {msg && <p className={msg.ok ? 'small' : 'error'} role="status">{msg.text}</p>}
      {files.length === 0 && last && imported && imported.untouched.length > 0 && (
        <>
          <p className="muted small">{t('im.last', { date: dateLabel(todayISO(new Date(parseHlc(last.from)!.wall)), lc) })}</p>
          <button className="btn" onClick={() => void undo()}>{t('im.undo')}</button>
        </>
      )}
    </div>
  );
}

function FileOptions({ ledger, file, plan, heading, count, skipDup, onChange, onRemove }: {
  ledger: Ledger;
  file: Loaded;
  plan: ImportPlan | undefined;
  /** Nome del file, conteggio e "Togli": solo quando i file sono più di uno. */
  heading: boolean;
  count: (n: number, dups: number) => string;
  skipDup: boolean;
  onChange: (patch: Partial<Loaded>) => void;
  onRemove: () => void;
}) {
  const t = useT(ledger);
  const { sheets, sheet } = file;
  const qif = sheets[sheet]?.qif;
  const accounts = ledger.accounts();
  // Il nome del conto serve solo se qualche riga è senza nota.
  const accountName = qif?.accounts.find((a, i) => a !== '' && qif.csv.rows[i]![3] === '');
  const entering = plan ? plan.items.filter((i) => !(skipDup && i.duplicate)) : [];

  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
      {heading && (
        <legend style={{ ...row, width: '100%', padding: 0, marginBottom: 8 }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <strong>{file.name}</strong>
            {plan && <span className="muted small"> — {count(entering.length, plan.items.filter((i) => i.duplicate).length)}</span>}
          </span>
          <button type="button" className="btn sm" onClick={onRemove} aria-label={`${t('im.remove')}: ${file.name}`}>{t('im.remove')}</button>
        </legend>
      )}
      {sheets.length > 1 && (
        <label>
          {t('im.sheet')}
          <select value={sheet} onChange={(e) => onChange({ sheet: Number(e.target.value) })}>
            {sheets.map((x, i) => <option key={i} value={i}>{x.name || `${t('im.sheet')} ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      {!plan && <p className="error" role="status">{t('im.noColumnsSheet')}</p>}
      {plan && (
        <>
          {accounts.length > 0 && [...file.accounts].map(([name, id]) => (
            <label key={name}>
              {file.accounts.size === 1 ? t('ac.account') : name ? t('im.accountOf', { name }) : t('im.accountOther')}
              <select value={id} onChange={(e) => onChange({ accounts: new Map(file.accounts).set(name, e.target.value) })}>
                <option value="">{t('ac.none')}</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          ))}
          {accounts.map((a) => {
            const n = entering.filter((i) => i.accountId === a.id && i.date < a.since).length;
            return n > 0 && <p key={a.id} className="muted small">{t('im.before', { name: a.name, date: dateLabel(a.since, ledger.settings.locale), n })}</p>;
          })}
          <label>
            {t('im.dateOrder')}
            <select value={file.dateOrder} onChange={(e) => onChange({ dateOrder: e.target.value as DateOrder })}>
              <option value="dmy">{t('im.dmy')}</option>
              <option value="mdy">{t('im.mdy')}</option>
            </select>
          </label>
          {accountName && (
            <label style={row}>
              <input type="checkbox" style={{ width: 'auto' }} checked={file.accountNotes} onChange={(e) => onChange({ accountNotes: e.target.checked })} />
              {t('im.accountNote', { name: accountName })}
            </label>
          )}
          {qif && (
            <p className="muted small">
              {qif.skipped.zero > 0 && <>{t('im.q.zero', { n: qif.skipped.zero })} </>}
              {qif.skipped.transfers > 0 && <>{t('im.q.transfers', { n: qif.skipped.transfers })} </>}
              {qif.skipped.investments > 0 && <>{t('im.q.invest', { n: qif.skipped.investments })}</>}
            </p>
          )}
          {plan.truncated && <p className="error">{t('im.truncated')}</p>}
          {plan.errors.length > 0 && (
            <div>
              <p className="error">{plan.errors.length === 1 ? t('im.errors1') : t('im.errors', { n: plan.errors.length })}</p>
              <ul className="small">
                {plan.errors.slice(0, 8).map((e, i) => (
                  <li key={i}>{t('im.line', { line: e.line, reason: t(`im.e.${e.code}`) })}</li>
                ))}
              </ul>
              {plan.errors.length > 8 && <p className="muted small">{t('im.moreErrors', { n: plan.errors.length - 8 })}</p>}
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
