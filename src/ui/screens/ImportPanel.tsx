import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_IMPORT_BYTES, planImport, type DateOrder, type UnknownCategoryPolicy } from '../../core/csvImport';
import { guessCategory } from '../../core/categoryGuess';
import { dateLabel } from '../../core/dates';
import { readImportFile, type ImportSource } from '../../core/importFile';
import { withAccountNotes } from '../../core/qifImport';
import { XlsxError } from '../../core/xlsxImport';
import type { Ledger } from '../../core/ledger';
import { builtinAliases } from '../../i18n';
import { categoryName, errorText, money, useT } from '../common';

export function ImportPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const file = useRef<HTMLInputElement>(null);
  // Un elemento per ogni foglio o tabella (per CSV e QIF ce n'è uno solo, senza nome).
  const [sheets, setSheets] = useState<ImportSource[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const source = sheets?.[sheetIdx];
  const parsed = source?.data ?? null;
  const qif = source?.qif;
  const [accountNotes, setAccountNotes] = useState(false);
  // Abbinamenti toccati dall'utente; '' vuol dire "segui la scelta generale".
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map());
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy');
  const [unknown, setUnknown] = useState<UnknownCategoryPolicy>('create');
  const [skipDup, setSkipDup] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const plan = useMemo(
    () =>
      parsed
        ? planImport(qif && accountNotes ? withAccountNotes(qif) : parsed.csv, parsed.cols, ledger.categories(), ledger.transactions(), {
            dateOrder,
            unknownCategory: unknown,
            aliases: builtinAliases(),
            mapping: chosen,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsed, qif, accountNotes, chosen, dateOrder, unknown, ledger.revision],
  );

  // I lettori sono pezzi a parte: si scaricano a riposo, così funzionano anche senza rete dopo la prima volta.
  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() => void Promise.all([import('read-excel-file/universal'), import('../../core/odf'), import('../../core/xls')]).catch(() => undefined));
  }, []);

  const analyze = async () => {
    setSheets(null);
    setSheetIdx(0);
    const f = file.current?.files?.[0];
    if (!f) return setMsg({ ok: false, text: t('bk.pickFile') });
    if (f.size > MAX_IMPORT_BYTES) return setMsg({ ok: false, text: t('im.tooBig') });
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const list = await readImportFile(bytes);
      // Si parte dal primo foglio che contiene una tabella riconoscibile.
      const first = list.findIndex((x) => x.data !== null);
      if (first === -1) return setMsg({ ok: false, text: t('im.noColumns') });
      if (list[first]!.data!.csv.rows.length === 0 && list.length === 1) return setMsg({ ok: false, text: t('im.empty') });
      setMsg(null);
      setSheetIdx(first);
      const q = list[first]!.qif;
      setAccountNotes(false);
      if (q?.dateOrder) setDateOrder(q.dateOrder);
      // Le categorie dei QIF vengono da altri programmi: si propone un abbinamento. Negli altri file decide l'utente.
      const guesses = new Map<string, string>();
      if (q) {
        const found = planImport(q.csv, q.cols, ledger.categories(), [], { dateOrder: 'dmy', unknownCategory: 'create', aliases: builtinAliases() }).unmatched;
        for (const u of found) guesses.set(u.key, guessCategory(u.name, u.kind, ledger.categories(), builtinAliases()) ?? '');
      }
      setChosen(guesses);
      setSheets(list);
    } catch (e) {
      if (e instanceof XlsxError) return setMsg({ ok: false, text: t(e.code === 'xls-old' ? 'im.xlsOld' : 'im.xlsInvalid') });
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  // Il nome del conto serve solo se qualche riga è senza nota.
  const accountName = qif?.accounts.find((a, i) => a !== '' && qif.csv.rows[i]![3] === '');
  const toImport = plan ? plan.items.filter((i) => !(skipDup && i.duplicate)) : [];
  const dups = plan ? plan.items.filter((i) => i.duplicate).length : 0;
  const lc = ledger.settings.locale;

  const commit = () => {
    if (!plan) return;
    try {
      const n = ledger.commitImport(plan, { skipDuplicates: skipDup });
      setSheets(null);
      if (file.current) file.current.value = '';
      setMsg({ ok: true, text: n === 0 ? t('im.nothing') : t('im.done', { n }) });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, ledger) });
    }
  };

  return (
    <div className="card">
      <h2>{t('im.title')}</h2>
      <p className="muted small">{t('im.help')}</p>
      <label>
        {t('im.file')}
        <input ref={file} type="file" accept=".csv,.txt,.xlsx,.xls,.ods,.odt,.qif,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet,application/vnd.oasis.opendocument.text" onChange={() => void analyze()} />
      </label>
      {sheets && sheets.length > 1 && (
        <label>
          {t('im.sheet')}
          <select value={sheetIdx} onChange={(e) => setSheetIdx(Number(e.target.value))}>
            {sheets.map((x, i) => <option key={i} value={i}>{x.name || `${t('im.sheet')} ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      {sheets && !parsed && <p className="error" role="status">{t('im.noColumnsSheet')}</p>}
      {parsed && plan && (
        <>
          <label>
            {t('im.dateOrder')}
            <select value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)}>
              <option value="dmy">{t('im.dmy')}</option>
              <option value="mdy">{t('im.mdy')}</option>
            </select>
          </label>
          <label>
            {t('im.unknown')}
            <select value={unknown} onChange={(e) => setUnknown(e.target.value as UnknownCategoryPolicy)}>
              <option value="create">{t('im.u.create')}</option>
              <option value="fallback">{t('im.u.fallback')}</option>
            </select>
          </label>
          <label style={{ flexDirection: 'row', display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} />
            {t('im.skipDup')}
          </label>
          {accountName && (
            <label style={{ flexDirection: 'row', display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={accountNotes} onChange={(e) => setAccountNotes(e.target.checked)} />
              {t('im.accountNote', { name: accountName })}
            </label>
          )}
          {plan.unmatched.length > 0 && (
            <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
              <legend><strong>{t('im.map')}</strong></legend>
              <p className="muted small">{t('im.map.help')}</p>
              {plan.unmatched.map((u) => (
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
          {qif && (
            <p className="muted small">
              {qif.skipped.zero > 0 && <>{t('im.q.zero', { n: qif.skipped.zero })} </>}
              {qif.skipped.transfers > 0 && <>{t('im.q.transfers', { n: qif.skipped.transfers })} </>}
              {qif.skipped.investments > 0 && <>{t('im.q.invest', { n: qif.skipped.investments })}</>}
            </p>
          )}

          <p role="status">
            <strong>{t('im.summary', { n: toImport.length })}</strong>
            {skipDup && dups > 0 ? t('im.summaryDup', { d: dups }) : ''}
            {plan.newCategories.length === 1 ? t('im.summaryNew1') : plan.newCategories.length > 1 ? t('im.summaryNew', { c: plan.newCategories.length }) : ''}
          </p>
          {plan.truncated && <p className="error">{t('im.truncated')}</p>}
          {plan.errors.length > 0 && (
            <div>
              <p className="error">{(plan.errors.length === 1 ? t('im.errors1') : t('im.errors', { n: plan.errors.length }))}</p>
              <ul className="small">
                {plan.errors.slice(0, 8).map((e, i) => (
                  <li key={i}>{t('im.line', { line: e.line, reason: t(`im.e.${e.code}`) })}</li>
                ))}
              </ul>
              {plan.errors.length > 8 && <p className="muted small">{t('im.moreErrors', { n: plan.errors.length - 8 })}</p>}
            </div>
          )}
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
    </div>
  );
}
