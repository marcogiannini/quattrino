import { detectColumns, type ColumnMap, type ParsedCsv } from './csvImport';

/**
 * Importazione da file Excel (.xlsx). Il file viene letto interamente nel browser (nessun invio in rete) e
 * ridotto allo stesso formato del CSV, così la validazione e l'anteprima sono quelle già esistenti.
 * Il contenuto è trattato come non fidato, come per il CSV.
 */

export type XlsxCell = string | number | boolean | Date | null | undefined;
export interface XlsxSheet {
  name: string;
  rows: XlsxCell[][];
}

export class XlsxError extends Error {
  constructor(readonly code: 'xls-old' | 'invalid') {
    super(code === 'xls-old' ? 'Formato .xls non supportato.' : 'File Excel non valido.');
    this.name = 'XlsxError';
  }
}

const startsWith = (b: Uint8Array, sig: number[]): boolean => sig.every((x, i) => b[i] === x);
/** I file .xlsx sono archivi ZIP ("PK"). */
export const isXlsx = (b: Uint8Array): boolean => startsWith(b, [0x50, 0x4b, 0x03, 0x04]);
/** Il vecchio formato .xls (OLE2) non è leggibile: si chiede di risalvarlo come .xlsx. */
export const isLegacyXls = (b: Uint8Array): boolean => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0]);

export const ZIP_MAX_ENTRIES = 500;
export const ZIP_MAX_ENTRY_BYTES = 50 * 1024 * 1024;
export const ZIP_MAX_TOTAL_BYTES = 100 * 1024 * 1024;

/**
 * Controllo preventivo dell'archivio ZIP (un .xlsx lo è) contro le "zip bomb": legge l'elenco dei file
 * dichiarato nella directory centrale e rifiuta archivi con troppi file o dimensioni decompresse
 * eccessive PRIMA di decomprimere. È una difesa sulle dimensioni dichiarate: non sostituisce il limite di 5 MB sul file.
 */
export function checkZipLimits(b: Uint8Array): boolean {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return false;
  const entries = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (entries > ZIP_MAX_ENTRIES || entries === 0xffff) return false;
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) return false;
    const size = dv.getUint32(p + 24, true);
    if (size === 0xffffffff || size > ZIP_MAX_ENTRY_BYTES) return false;
    total += size;
    if (total > ZIP_MAX_TOTAL_BYTES) return false;
    p += 46 + dv.getUint16(p + 28, true) + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return true;
}

/** Legge tutti i fogli. Il lettore (con le sue dipendenze) viene caricato solo quando serve. */
export async function readXlsx(bytes: Uint8Array): Promise<XlsxSheet[]> {
  if (isLegacyXls(bytes)) throw new XlsxError('xls-old');
  if (!isXlsx(bytes) || !checkZipLimits(bytes)) throw new XlsxError('invalid');
  try {
    const { default: readExcelFile } = await import('read-excel-file/universal');
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const sheets = (await readExcelFile(buf)) as { sheet: string; data: XlsxCell[][] }[];
    return sheets.map((s) => ({ name: s.sheet, rows: s.data }));
  } catch {
    throw new XlsxError('invalid');
  }
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** Le date di Excel sono mezzanotte UTC: si leggono i campi UTC per non spostare il giorno col fuso orario. */
export function dateCellToISO(d: Date): string | null {
  const t = d.getTime();
  return Number.isNaN(t) ? null : `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Importi come testo con la virgola decimale (due decimali): è il formato che il lettore degli importi capisce senza ambiguità. */
const amountText = (n: number): string => n.toFixed(2).replace('.', ',');

function cellText(c: XlsxCell, asAmount: boolean): string {
  if (c === null || c === undefined) return '';
  if (c instanceof Date) return dateCellToISO(c) ?? '';
  if (typeof c === 'number') return Number.isFinite(c) ? (asAmount ? amountText(c) : String(c)) : '';
  if (typeof c === 'boolean') return c ? 'TRUE' : 'FALSE';
  return String(c);
}

const HEADER_SCAN_ROWS = 30;

/**
 * Trova la riga d'intestazione (gli estratti conto hanno spesso titoli e saldi sopra la tabella) e
 * restituisce i dati nel formato del CSV, oppure null se non ci sono le colonne "Data" e "Importo".
 */
export function sheetToParsed(rows: readonly XlsxCell[][]): { csv: ParsedCsv; cols: ColumnMap } | null {
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN_ROWS); i++) {
    const header = (rows[i] ?? []).map((c) => cellText(c, false).trim());
    const cols = detectColumns(header);
    if (!cols) continue;
    const body = rows.slice(i + 1).map((r) => {
      const out: string[] = [];
      for (let j = 0; j < header.length; j++) out.push(cellText(r[j], j === cols.amount));
      return out;
    });
    // Le righe vuote in coda (frequenti nei fogli formattati) non sono dati.
    while (body.length > 0 && body[body.length - 1]!.every((c) => c.trim() === '')) body.pop();
    return { csv: { delimiter: ';', header, rows: body }, cols };
  }
  return null;
}
