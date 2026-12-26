import { categoryName, translator, type Key, type TFn } from '../i18n';
import { personNames } from './backup';
import type { Category, Person, Transaction } from './types';

/** Esportazione .xlsx senza librerie: pochi file XML in un archivio ZIP non compresso. */

const xml = (s: string): string =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const local: number[] = [];
  const central: number[] = [];
  const u16 = (a: number[], v: number) => a.push(v & 255, (v >>> 8) & 255);
  const u32 = (a: number[], v: number) => {
    u16(a, v & 0xffff);
    u16(a, v >>> 16);
  };
  const bytes = (a: number[], b: Uint8Array) => {
    for (const x of b) a.push(x);
  };
  for (const [name, text] of files) {
    const n = enc.encode(name);
    const data = enc.encode(text);
    const crc = crc32(data);
    const offset = local.length;
    u32(local, 0x04034b50);
    for (const v of [20, 0x0800, 0, 0, 0x21]) u16(local, v);
    for (const v of [crc, data.length, data.length]) u32(local, v);
    u16(local, n.length);
    u16(local, 0);
    bytes(local, n);
    bytes(local, data);
    u32(central, 0x02014b50);
    for (const v of [20, 20, 0x0800, 0, 0, 0x21]) u16(central, v);
    for (const v of [crc, data.length, data.length]) u32(central, v);
    u16(central, n.length);
    for (let i = 0; i < 4; i++) u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    bytes(central, n);
  }
  const end: number[] = [];
  u32(end, 0x06054b50);
  for (const v of [0, 0, files.length, files.length]) u16(end, v);
  u32(end, central.length);
  u32(end, local.length);
  u16(end, 0);
  return Uint8Array.from(local.concat(central, end));
}

/** Giorni dal 30/12/1899: il modo in cui Excel conserva le date. */
const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

export function transactionsToXlsx(txs: readonly Transaction[], categories: readonly Category[], t: TFn = translator('it'), people: readonly Person[] = []): Uint8Array {
  const who = personNames(people, t);
  const names = new Map(categories.map((c) => [c.id, categoryName(t, c)]));
  const text = (v: string, style = 0) => `<c t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  // Ogni cella porta il suo indirizzo (A1, B1…): alcuni lettori lo pretendono.
  const row = (n: number, cells: string[]) => `<row r="${n}">${cells.map((c, i) => c.replace('<c', `<c r="${'ABCDEFG'[i]}${n}"`)).join('')}</row>`;
  const rows = [row(1, [...t('csv.header').split(';'), ...(who ? [t('pe.person')] : [])].map((h) => text(h, 3)))];
  for (const x of [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1))) {
    const amount = ((x.type === 'income' ? 1 : -1) * x.amountCents) / 100;
    rows.push(
      row(rows.length + 1, [
        `<c s="1"><v>${serial(x.date)}</v></c>`,
        text(x.type === 'income' ? t('csv.income') : t('csv.expense')),
        text(names.get(x.categoryId) ?? t('csv.removed')),
        `<c s="2"><v>${amount.toFixed(2)}</v></c>`,
        text(x.payment ? t(`pay.${x.payment}` as Key) : ''),
        text(x.note),
        ...(who ? [text(who(x))] : []),
      ]),
    );
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const cols = [12, 10, 24, 12, 18, 40, ...(who ? [18] : [])].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Quattrino" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    // Stili: 1 = data, 2 = importo con due decimali, 3 = intestazione in grassetto.
    ['xl/styles.xml', `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}"><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`],
  ]);
}
