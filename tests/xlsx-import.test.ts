import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { planImport } from '../src/core/csvImport';
import { isLegacyXls, isXlsx, readXlsx, sheetToParsed, XlsxError, type XlsxSheet } from '../src/core/xlsxImport';
import { builtinAliases } from '../src/i18n';
import { newLedger } from './helpers';

type Cell = string | number | { date: string } | null;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const serial = (iso: string) => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000);
const col = (i: number) => String.fromCharCode(65 + i);

/** Costruisce un .xlsx minimo ma valido (come lo salverebbe Excel: stringhe condivise, date come numeri + formato). */
function makeXlsx(sheets: { name: string; rows: Cell[][] }[]): Uint8Array {
  const strings: string[] = [];
  const sst = (s: string) => {
    let i = strings.indexOf(s);
    if (i < 0) i = strings.push(s) - 1;
    return i;
  };
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`),
  };
  sheets.forEach((s, si) => {
    const rows = s.rows
      .map((r, ri) => {
        const cells = r
          .map((c, ci) => {
            const ref = `${col(ci)}${ri + 1}`;
            if (c === null) return '';
            if (typeof c === 'string') return `<c r="${ref}" t="s"><v>${sst(c)}</v></c>`;
            if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
            return `<c r="${ref}" s="1"><v>${serial(c.date)}</v></c>`;
          })
          .join('');
        return `<row r="${ri + 1}">${cells}</row>`;
      })
      .join('');
    files[`xl/worksheets/sheet${si + 1}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`);
  });
  files['xl/sharedStrings.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map((x) => `<si><t xml:space="preserve">${esc(x)}</t></si>`).join('')}</sst>`);
  return zipSync(files);
}

describe('importazione Excel (.xlsx)', () => {
  it('legge fogli, date (come data, non come numero) e importi', async () => {
    const bytes = makeXlsx([
      { name: 'Movimenti', rows: [['Data', 'Descrizione', 'Importo', 'Categoria'], [{ date: '2026-11-05' }, 'Caffè', -1.2, 'Alimentari'], [{ date: '2026-11-06' }, 'Stipendio', 2100, 'Stipendio']] },
      { name: 'Note', rows: [['Appunti']] },
    ]);
    expect(isXlsx(bytes)).toBe(true);
    const sheets = await readXlsx(bytes);
    expect(sheets.map((s) => s.name)).toEqual(['Movimenti', 'Note']);
    const p = sheetToParsed(sheets[0]!.rows)!;
    expect(p.csv.header).toEqual(['Data', 'Descrizione', 'Importo', 'Categoria']);
    expect(p.csv.rows).toEqual([
      ['2026-11-05', 'Caffè', '-1,20', 'Alimentari'],
      ['2026-11-06', 'Stipendio', '2100,00', 'Stipendio'],
    ]);
    expect(sheetToParsed(sheets[1]!.rows)).toBeNull(); // foglio senza tabella
  });

  it('salta titoli e saldi sopra la tabella e le righe vuote in fondo', () => {
    const rows: (string | number | null)[][] = [['Estratto conto'], ['Saldo iniziale', 1000], [], ['Data', 'Importo'], ['05/11/2026', -10.5], [null, null], [null]];
    const p = sheetToParsed(rows)!;
    expect(p.csv.rows).toEqual([['05/11/2026', '-10,50']]);
  });

  it('i numeri nelle colonne di testo restano com’erano (niente ",00" su un numero di assegno)', () => {
    const p = sheetToParsed([['Data', 'Importo', 'Nota'], ['2026-11-05', 10, 12345]])!;
    expect(p.csv.rows[0]).toEqual(['2026-11-05', '10,00', '12345']);
  });

  it('si importa con lo stesso piano del CSV: segno, categorie, duplicati', async () => {
    const { ledger } = await newLedger();
    const bytes = makeXlsx([{ name: 'F1', rows: [['Data', 'Importo', 'Categoria', 'Nota', 'Pagamento'], [{ date: '2026-11-05' }, -32, 'Ristoranti e bar', 'Cena', 'Carta di credito'], [{ date: '2026-11-06' }, 45, 'Rimborsi', '', 'Bonifico'], [{ date: '2026-11-07' }, -5, 'Categoria nuova', '', '']] }]);
    const sheet = (await readXlsx(bytes))[0]!;
    const p = sheetToParsed(sheet.rows)!;
    const plan = planImport(p.csv, p.cols, ledger.categories(), ledger.transactions(), { dateOrder: 'dmy', unknownCategory: 'create', aliases: builtinAliases() });
    expect(plan.errors).toEqual([]);
    expect(plan.items.map((i) => [i.date, i.type, i.amountCents, i.categoryId, i.payment])).toEqual([
      ['2026-11-05', 'expense', 3200, 'cat-ristoranti', 'credit'],
      ['2026-11-06', 'income', 4500, 'cat-rimborsi', 'transfer'],
      ['2026-11-07', 'expense', 500, null, undefined],
    ]);
    expect(ledger.commitImport(plan, { skipDuplicates: true }).count).toBe(3);
    const again = planImport(p.csv, p.cols, ledger.categories(), ledger.transactions(), { dateOrder: 'dmy', unknownCategory: 'create', aliases: builtinAliases() });
    expect(again.items.filter((i) => i.duplicate)).toHaveLength(3); // reimportare lo stesso file non duplica
  });

  it('rifiuta file non xlsx con messaggi distinti', async () => {
    const old = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
    expect(isLegacyXls(old)).toBe(true);
    await expect(readXlsx(old)).rejects.toMatchObject({ code: 'invalid' });
    await expect(readXlsx(new TextEncoder().encode('Data;Importo'))).rejects.toBeInstanceOf(XlsxError);
    await expect(readXlsx(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).rejects.toMatchObject({ code: 'invalid' }); // zip rotto
  });
});

export type { XlsxSheet };

describe('limiti dell’archivio zip', () => {
  it('rifiuta troppi file e dimensioni decompresse eccessive, accetta un file normale', async () => {
    const { checkZipLimits } = await import('../src/core/xlsxImport');
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 600; i++) many[`f${i}.xml`] = strToU8('x');
    expect(checkZipLimits(zipSync(many))).toBe(false);
    const big = zipSync({ 'a.xml': new Uint8Array(60 * 1024 * 1024) });
    expect(big.length).toBeLessThan(1024 * 1024); // si comprime moltissimo: è il caso "zip bomb"
    expect(checkZipLimits(big)).toBe(false);
    expect(checkZipLimits(zipSync({ 'a.xml': strToU8('<a/>') }))).toBe(true);
    await expect(readXlsx(big)).rejects.toMatchObject({ code: 'invalid' });
  });
});
