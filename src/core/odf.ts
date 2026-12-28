import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MAX_IMPORT_ROWS } from './csvImport';
import type { ExportCell, ExportTable } from './exportTable';
import { checkZipLimits, XlsxError, type XlsxCell, type XlsxSheet } from './xlsxImport';

/**
 * OpenDocument: foglio di calcolo (.ods) e documento di testo (.odt) con una tabella.
 * I due formati descrivono le tabelle allo stesso modo, quindi lettura e scrittura sono comuni.
 */

export type OdfKind = 'ods' | 'odt';
const MIME = 'application/vnd.oasis.opendocument.';
export const ODF_MIME: Record<OdfKind, string> = { ods: `${MIME}spreadsheet`, odt: `${MIME}text` };
const MAX_COLUMNS = 100;
/** Colonna degli importi, allineata a destra. */
const AMOUNT = 3;

/** Il primo file dell'archivio, non compresso, dichiara il tipo di documento. */
export function odfKind(b: Uint8Array): OdfKind | null {
  if (b[0] !== 0x50 || b[1] !== 0x4b) return null;
  const head = String.fromCharCode(...b.subarray(0, 200));
  return head.includes(ODF_MIME.ods) ? 'ods' : head.includes(ODF_MIME.odt) ? 'odt' : null;
}

// ---------------------------------------------------------------- scrittura

const xml = (s: string): string =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** In ODF gli spazi ripetuti, i tabulatori e gli a capo hanno un elemento proprio. */
const inline = (s: string): string =>
  xml(s)
    .replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`)
    .replace(/\t/g, '<text:tab/>')
    .replace(/\r?\n|\r/g, '<text:line-break/>');

const NS = ['office', 'style', 'text', 'table'].map((n) => ` xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join('') +
  ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"';
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';

export function amountText(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(abs % 100).padStart(2, '0')}`;
}

export function tableToOdf(kind: OdfKind, table: ExportTable, title = 'Quattrino'): Uint8Array {
  const p = (s: string, style: string) => `<text:p${kind === 'odt' ? ` text:style-name="${style}"` : ''}>${inline(s)}</text:p>`;
  const cell = (c: ExportCell): string => {
    if (typeof c === 'string') return `<table:table-cell table:style-name="cT" office:value-type="string">${p(c, 'pT')}</table:table-cell>`;
    if ('date' in c) return `<table:table-cell table:style-name="cD" office:value-type="date" office:date-value="${c.date}">${p(c.date.split('-').reverse().join('/'), 'pT')}</table:table-cell>`;
    return `<table:table-cell table:style-name="cN" office:value-type="float" office:value="${(c.cents / 100).toFixed(2)}">${p(amountText(c.cents), 'pN')}</table:table-cell>`;
  };
  const row = (cells: string[]) => `<table:table-row>${cells.join('')}</table:table-row>`;
  // La riga d'intestazione si ripete in cima a ogni pagina.
  const header = `<table:table-header-rows>${row(table.header.map((h, i) => `<table:table-cell table:style-name="${i === AMOUNT ? 'cHN' : 'cH'}" office:value-type="string">${p(h, i === AMOUNT ? 'pHN' : 'pH')}</table:table-cell>`))}</table:table-header-rows>`;
  const total = table.widths.reduce((a, w) => a + w, 0);
  // Nel documento le colonne riempiono la pagina A4 orizzontale (25,7 cm utili), nel foglio seguono i caratteri.
  const width = (w: number) => `${(kind === 'odt' ? (w / total) * 25.7 : w * 0.21).toFixed(2)}cm`;
  const colStyles = table.widths.map((w, i) => `<style:style style:name="w${i}" style:family="table-column"><style:table-column-properties style:column-width="${width(w)}"/></style:style>`).join('');
  const pad = kind === 'odt' ? '<style:table-cell-properties fo:padding="0.1cm" fo:border-bottom="0.5pt solid #cccccc"/>' : '';
  const cs = (name: string, data: string, extra = '') => `<style:style style:name="${name}" style:family="table-cell"${data ? ` style:data-style-name="${data}"` : ''}>${pad}${extra}</style:style>`;
  const ps = (name: string, para: string, text: string) => `<style:style style:name="${name}" style:family="paragraph"><style:paragraph-properties${para}/><style:text-properties${text}/></style:style>`;
  const styles =
    '<number:date-style style:name="nD"><number:day number:style="long"/><number:text>/</number:text><number:month number:style="long"/><number:text>/</number:text><number:year number:style="long"/></number:date-style>' +
    '<number:number-style style:name="nN"><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/></number:number-style>' +
    colStyles + cs('cT', '') + cs('cD', 'nD') + cs('cN', 'nN') +
    cs('cH', '', kind === 'ods' ? '<style:text-properties fo:font-weight="bold"/>' : '') +
    cs('cHN', '', kind === 'ods' ? '<style:paragraph-properties fo:text-align="end"/><style:text-properties fo:font-weight="bold"/>' : '') +
    (kind === 'odt'
      ? ps('pT', '', ' fo:font-size="9pt"') + ps('pN', ' fo:text-align="end"', ' fo:font-size="9pt"') + ps('pH', '', ' fo:font-size="9pt" fo:font-weight="bold"') +
        ps('pHN', ' fo:text-align="end"', ' fo:font-size="9pt" fo:font-weight="bold"') +
        ps('pTitle', ' fo:margin-bottom="0.4cm"', ' fo:font-size="16pt" fo:font-weight="bold"') +
        '<style:style style:name="tb" style:family="table"><style:table-properties style:width="25.7cm" table:align="left"/></style:style>'
      : '');
  const body =
    (kind === 'odt' ? `<text:p text:style-name="pTitle">${inline(title)}</text:p>` : '') +
    `<table:table table:name="Quattrino"${kind === 'odt' ? ' table:style-name="tb"' : ''}>${table.widths.map((_, i) => `<table:table-column table:style-name="w${i}"/>`).join('')}${header}${table.rows.map((r) => row(r.map(cell))).join('')}</table:table>`;
  const wrap = kind === 'odt' ? 'text' : 'spreadsheet';
  const content = `${HEAD}<office:document-content${NS} office:version="1.3"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:${wrap}>${body}</office:${wrap}></office:body></office:document-content>`;
  const page = `${HEAD}<office:document-styles${NS} office:version="1.3"><office:automatic-styles><style:page-layout style:name="pl"><style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape" fo:margin="2cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pl"/></office:master-styles></office:document-styles>`;
  const manifest = `${HEAD}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${ODF_MIME[kind]}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>`;
  return zipSync({
    mimetype: [strToU8(ODF_MIME[kind]), { level: 0 }],
    'content.xml': strToU8(content),
    'styles.xml': strToU8(page),
    'META-INF/manifest.xml': strToU8(manifest),
  });
}

// ------------------------------------------------------------------ lettura

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

function cellValue(type: string | undefined, a: (k: string) => string | undefined, text: string): XlsxCell {
  if (type === 'date') {
    const d = new Date(`${(a('office:date-value') ?? '').slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (type === 'float' || type === 'currency' || type === 'percentage') {
    const n = Number(a('office:value'));
    if (Number.isFinite(n)) return n;
  }
  return text;
}

/** Legge le tabelle di un .ods o .odt. Quelle annidate in una cella vengono ignorate. */
export function readOdf(bytes: Uint8Array): XlsxSheet[] {
  if (!odfKind(bytes) || !checkZipLimits(bytes)) throw new XlsxError('invalid');
  let content: string;
  try {
    content = strFromU8(unzipSync(bytes, { filter: (f) => f.name === 'content.xml' })['content.xml']!);
  } catch {
    throw new XlsxError('invalid');
  }
  // Un file protetto da password ha un content.xml illeggibile.
  if (!content.includes('document-content') || /<!DOCTYPE/i.test(content.slice(0, 4096))) throw new XlsxError('invalid');

  const sheets: XlsxSheet[] = [];
  let sheet: XlsxSheet | null = null;
  let depth = 0;
  let row: XlsxCell[] = [];
  let rowRepeat = 1;
  let cell: { attrs: (k: string) => string | undefined; repeat: number } | null = null;
  let text = '';
  let paragraphs = 0;
  let inPara = 0;
  let skip = 0;

  const endCell = () => {
    if (!cell) return;
    const v = cellValue(cell.attrs('office:value-type'), cell.attrs, text);
    for (let i = 0; i < cell.repeat && row.length < MAX_COLUMNS; i++) row.push(v);
    cell = null;
  };
  const endRow = () => {
    while (row.length > 0 && row[row.length - 1] === '') row.pop();
    // Le righe vuote ripetute (fino al fondo del foglio) contano una volta sola.
    const n = row.length === 0 ? 1 : rowRepeat;
    for (let i = 0; i < n && sheet && sheet.rows.length <= MAX_IMPORT_ROWS + 40; i++) sheet.rows.push(row);
    row = [];
  };

  const re = /<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  for (let m = re.exec(content); m; m = re.exec(content)) {
    if (m[5] !== undefined) {
      if (cell && inPara > 0 && skip === 0 && depth === 1 && text.length < 2000) text += decode(m[5]);
      continue;
    }
    const name = m[2]!;
    const close = m[1] === '/';
    const empty = m[4] === '/';
    // I commenti e il testo eliminato con le revisioni non fanno parte della cella.
    if (name === 'office:annotation' || name === 'text:tracked-changes' || name === 'text:note') {
      if (!empty) skip += close ? -1 : 1;
      continue;
    }
    if (skip > 0) continue;
    if (name === 'table:table') {
      if (close) {
        depth--;
        if (depth === 0) sheet = null;
      } else if (!empty && ++depth === 1) {
        sheet = { name: decode(/table:name="([^"]*)"/.exec(m[3]!)?.[1] ?? ''), rows: [] };
        sheets.push(sheet);
      }
      continue;
    }
    if (depth !== 1) continue;
    const src = m[3]!;
    const attrs = (k: string): string | undefined => {
      const x = new RegExp(`\\s${k}=(?:"([^"]*)"|'([^']*)')`).exec(src);
      return x ? decode(x[1] ?? x[2] ?? '') : undefined;
    };
    if (name === 'table:table-row') {
      if (close) endRow();
      else {
        row = [];
        rowRepeat = Math.max(1, Number(attrs('table:number-rows-repeated')) || 1);
        if (empty) endRow();
      }
    } else if (name === 'table:table-cell' || name === 'table:covered-table-cell') {
      if (close) endCell();
      else {
        text = '';
        paragraphs = 0;
        cell = { attrs, repeat: Math.max(1, Number(attrs('table:number-columns-repeated')) || 1) };
        if (empty) endCell();
      }
    } else if (cell && (name === 'text:p' || name === 'text:h')) {
      if (close) inPara--;
      else {
        if (paragraphs++ > 0) text += ' ';
        if (!empty) inPara++;
      }
    } else if (cell && !close) {
      if (name === 'text:s') text += ' '.repeat(Math.min(200, Number(attrs('text:c')) || 1));
      else if (name === 'text:tab' || name === 'text:line-break') text += ' ';
    }
  }
  if (sheets.length === 0) return [{ name: '', rows: [] }];
  return sheets;
}
