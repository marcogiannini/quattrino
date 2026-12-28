import { describe, expect, it } from 'vitest';
import { guessCategory } from '../src/core/categoryGuess';
import { mappingKey, planImport } from '../src/core/csvImport';
import { DEFAULT_CATEGORIES } from '../src/core/defaults';
import { exportTransactions, TX_FORMATS } from '../src/core/exportFile';
import { exportTable, type ExportTable } from '../src/core/exportTable';
import { readImportFile } from '../src/core/importFile';
import { odfKind, readOdf, tableToOdf } from '../src/core/odf';
import { isQif, normalizeQifDate, parseQif, withAccountNotes } from '../src/core/qifImport';
import { readXls, tableToXls } from '../src/core/xls';
import { sheetToParsed } from '../src/core/xlsxImport';
import { builtinAliases, LANGUAGES, translator } from '../src/i18n';
import { newLedger } from './helpers';

const opts = { dateOrder: 'dmy', unknownCategory: 'create', aliases: builtinAliases() } as const;

async function sample() {
  const { ledger } = await newLedger();
  ledger.addTransaction({ type: 'expense', amountCents: 123456, categoryId: 'cat-casa', date: '2026-01-31', note: 'Più  spazi & <tag> "virgolette" €', payment: 'transfer' });
  ledger.addTransaction({ type: 'income', amountCents: 5, categoryId: 'cat-stipendio', date: '2026-02-28', note: '' });
  ledger.addTransaction({ type: 'expense', amountCents: 2790, categoryId: 'cat-telefono', date: '2024-02-29', note: '=1+1' });
  return ledger;
}

describe('esportazione e reimportazione', () => {
  it('ogni formato, in ogni lingua, torna uguale e non crea doppioni', async () => {
    const ledger = await sample();
    for (const { lang } of LANGUAGES) for (const f of TX_FORMATS) {
      const { data } = await exportTransactions(f, ledger.transactions(), ledger.categories(), translator(lang));
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      const [src] = await readImportFile(bytes);
      const plan = planImport(src!.data!.csv, src!.data!.cols, ledger.categories(), ledger.transactions(), opts);
      expect(plan.errors, `${lang} ${f}`).toEqual([]);
      expect(plan.items.map((i) => [i.date, i.type, i.amountCents, i.categoryId, i.payment, i.note, i.duplicate]), `${lang} ${f}`).toEqual([
        ['2024-02-29', 'expense', 2790, 'cat-telefono', undefined, '=1+1', true],
        ['2026-01-31', 'expense', 123456, 'cat-casa', 'transfer', 'Più  spazi & <tag> "virgolette" €', true],
        ['2026-02-28', 'income', 5, 'cat-stipendio', undefined, '', true],
      ]);
    }
  });

  it('.xls: molti testi su più record e più fogli oltre il limite di righe', async () => {
    const rows: ExportTable['rows'] = Array.from({ length: 3000 }, (_, i) => [{ date: '2026-03-01' }, 'Uscita', `Categoria ${i % 7}`, { cents: -(i + 1) }, '', `Nota numero ${i} – ${'è'.repeat(i % 60)}`]);
    const table = { ...exportTable([], []), rows };
    const [one] = readXls(tableToXls(table));
    expect(one!.rows).toHaveLength(3001);
    expect(one!.rows[3000]!.slice(2)).toEqual(['Categoria 3', -30, null, `Nota numero 2999 – ${'è'.repeat(2999 % 60)}`]);
    const split = readXls(tableToXls(table, 2000));
    expect(split.map((s) => [s.name, s.rows.length])).toEqual([['Quattrino', 2001], ['Quattrino 2', 1001]]);
  });

  it('.xls: oltre 7 MB il contenitore usa i settori DIFAT', () => {
    const note = 'x'.repeat(190);
    const rows: ExportTable['rows'] = Array.from({ length: 19000 }, (_, i) => [{ date: '2026-03-01' }, 'Uscita', 'Casa', { cents: -1 }, '', `${i}${note}`]);
    const bytes = tableToXls({ ...exportTable([], []), rows });
    expect(bytes.length).toBeGreaterThan(7.2e6);
    expect(readXls(bytes)[0]!.rows[19000]![5]).toBe(`18999${note}`);
  });

  it('file vuoti, troncati o casuali vengono rifiutati senza bloccarsi', () => {
    const table = exportTable([], []);
    const xls = tableToXls(table);
    const odt = tableToOdf('odt', table);
    expect(sheetToParsed(readXls(xls)[0]!.rows)!.csv.rows).toEqual([]);
    for (const n of [8, 100, 600, 3000]) expect(() => readXls(xls.slice(0, n))).toThrow('File non valido.');
    for (const n of [100, 500]) expect(() => readOdf(odt.slice(0, n))).toThrow('File non valido.');
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let i = 0; i < 400; i++) {
      const x = xls.slice();
      for (let k = 0; k < 6; k++) x[rnd() % x.length] = rnd() & 255;
      try {
        readXls(x);
      } catch (e) {
        expect((e as Error).name).toBe('XlsxError');
      }
    }
  });

  it('OpenDocument: righe e celle ripetute, commenti e più tabelle', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const c = (t: string, a = '') => `<table:table-cell office:value-type="string"${a}><text:p>${t}</text:p></table:table-cell>`;
    const content = `<office:document-content><office:body><office:spreadsheet><table:table table:name="Vuoto"/><table:table table:name="A &amp; B"><table:table-row>${c('Data')}${c('Importo')}${c('Nota')}</table:table-row><table:table-row table:number-rows-repeated="2">${c('05/03/26')}<table:table-cell office:value-type="currency" office:value="-12.5"><office:annotation><text:p>commento</text:p></office:annotation><text:p>-12,50 €</text:p></table:table-cell>${c('<text:span>uno</text:span><text:s text:c="2"/>due', ' table:number-columns-repeated="1"')}</table:table-row><table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="16384"/></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>`;
    const file = zipSync({ mimetype: [strToU8('application/vnd.oasis.opendocument.spreadsheet'), { level: 0 }], 'content.xml': strToU8(content) });
    expect(odfKind(file)).toBe('ods');
    const src = await readImportFile(file);
    expect(src.map((s) => [s.name, s.data === null])).toEqual([['A & B', false]]);
    const plan = planImport(src[0]!.data!.csv, src[0]!.data!.cols, DEFAULT_CATEGORIES, [], opts);
    expect(plan.items.map((i) => [i.date, i.amountCents, i.type, i.note])).toEqual([
      ['2026-03-05', 1250, 'expense', 'uno  due'],
      ['2026-03-05', 1250, 'expense', 'uno  due'],
    ]);
  });
});

describe('QIF', () => {
  const file = `!Account
NMy Vodafone
TCash
^
!Type:Cash
D18/04/24
T-93,63
LAbitazione:Telefono
^
D20/03/26
T0,00
LAbitazione:Telefono
^
D21/03/26
T-50,00
PStazione
Mpieno
LAuto:Carburante
^
D22/03/26
T-100,00
L[Conto corrente]
^
D23/03/26
T-30,00
PSupermercato
SAlimentari
$-20,00
SCasa:Pulizia
Edetersivi
$-10,00
^
D24/03/26
T1.500,00
LStipendio`;

  it('legge spese, entrate, parti divise e salta zero e trasferimenti', () => {
    const q = parseQif(file);
    expect(q.csv.rows).toEqual([
      ['18/4/2024'.replace('/4/', '/04/'), '-93,63', 'Abitazione:Telefono', ''],
      ['21/03/2026', '-50,00', 'Auto:Carburante', 'Stazione — pieno'],
      ['23/03/2026', '-20,00', 'Alimentari', 'Supermercato'],
      ['23/03/2026', '-10,00', 'Casa:Pulizia', 'Supermercato — detersivi'],
      ['24/03/2026', '1.500,00', 'Stipendio', ''],
    ]);
    expect(q.skipped).toEqual({ transfers: 1, zero: 1, investments: 0 });
    expect(q.dateOrder).toBe('dmy');
    expect(q.csv.lines![0]).toBe(6);
    expect(withAccountNotes(q).rows.map((r) => r[3])).toEqual(['My Vodafone', 'Stazione — pieno', 'Supermercato', 'Supermercato — detersivi', 'My Vodafone']);
  });

  it('abbina le categorie scelte, riconosce i doppioni e segnala la riga giusta', async () => {
    const { ledger } = await newLedger();
    const q = parseQif(file.replace('D21/03/26', 'Dieri'));
    const mapping = new Map([[mappingKey('Abitazione:Telefono', 'expense'), 'cat-telefono']]);
    const plan = planImport(q.csv, q.cols, ledger.categories(), [], { ...opts, mapping });
    expect(plan.errors).toEqual([{ line: 14, code: 'date' }]);
    expect(plan.unmatched.map((u) => [u.name, u.kind, u.count])).toEqual([['Abitazione:Telefono', 'expense', 1], ['Casa:Pulizia', 'expense', 1]]);
    expect(plan.newCategories).toEqual([{ name: 'Casa:Pulizia', kind: 'expense' }]);
    ledger.commitImport(plan, { skipDuplicates: true });
    const pulizia = ledger.categories().find((c) => c.name === 'Casa:Pulizia')!;
    expect(pulizia).toBeTruthy();
    const again = planImport(q.csv, q.cols, ledger.categories(), ledger.transactions(), { ...opts, mapping });
    expect(again.items.every((i) => i.duplicate)).toBe(true);
    // Un abbinamento verso una categoria di tipo sbagliato viene ignorato.
    const wrong = planImport(q.csv, q.cols, DEFAULT_CATEGORIES, [], { ...opts, mapping: new Map([[mappingKey('Abitazione:Telefono', 'expense'), 'cat-stipendio']]) });
    expect(wrong.items[0]!.categoryId).toBeNull();
  });

  it('date di Quicken, investimenti, conti multipli e parti che non tornano', () => {
    expect(["1/15'26", "1/ 5' 6", '12/31/98', '15.1.26', '3-4-2026', '2026-01-15'].map(normalizeQifDate)).toEqual(['1/15/2026', '1/5/2006', '12/31/1998', '15/1/2026', '3/4/2026', '2026-01-15']);
    const q = parseQif("!Option:AutoSwitch\n!Account\nNUno\nTBank\n^\nNDue\nTBank\n^\n!Clear:AutoSwitch\n!Type:Cat\nNCasa\nE\n^\n!Account\nNUno\n^\n!Type:Bank\nD1/15'26\nT-1,234.56\nLHome\nSFood\n$-1.00\n^\n!Account\nNDue\n^\n!Type:Bank\nD1/16'26\nU-2.00\n^\n!Type:Invst\nD1/16'26\nNBuy\nT5\n^\n");
    expect(q.csv.rows).toEqual([['1/15/2026', '-1,234.56', 'Home', ''], ['1/16/2026', '-2.00', '', '']]);
    expect(q.accounts).toEqual(['Uno', 'Due']);
    expect(q.dateOrder).toBe('mdy');
    expect(q.skipped.investments).toBe(1);
    const plan = planImport(q.csv, q.cols, DEFAULT_CATEGORIES, [], { ...opts, dateOrder: 'mdy' });
    expect(plan.items.map((i) => [i.date, i.amountCents])).toEqual([['2026-01-15', 123456], ['2026-01-16', 200]]);
  });

  it('riconosce il QIF dal contenuto, anche in Windows-1252', async () => {
    expect(isQif('Data;Importo')).toBe(false);
    const bytes = Uint8Array.from('!Type:Cash\r\nD21/07/21\r\nT-76,61\r\nLAbitazione:Elettricit\xe0\r\n^\r\n', (c) => c.charCodeAt(0));
    const [src] = await readImportFile(bytes);
    expect(src!.qif!.csv.rows).toEqual([['21/07/2021', '-76,61', 'Abitazione:Elettricità', '']]);
  });

  it('propone la categoria', () => {
    const g = (n: string, k: 'expense' | 'income' = 'expense') => guessCategory(n, k, DEFAULT_CATEGORIES, builtinAliases());
    expect(['Abitazione:Telefono', 'Abitazione:Elettricità', 'Auto:Carburante', 'Abitazione', 'Bills:Electric', 'Groceries', 'Xyz'].map((n) => g(n))).toEqual(['cat-telefono', 'cat-utenze', 'cat-auto', 'cat-casa', 'cat-utenze', 'cat-alimentari', null]);
    expect(g('Salary', 'income')).toBe('cat-stipendio');
    expect(g('Telefono', 'income')).toBeNull();
  });
});
