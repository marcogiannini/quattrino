import { detectColumns, parseCsv, type ColumnMap, type ParsedCsv } from './csvImport';
import { isQif, parseQif, type QifResult } from './qifImport';
import { isLegacyXls, isXlsx, readXlsx, sheetToParsed, type XlsxSheet } from './xlsxImport';

/** Riconosce il formato dal contenuto (non dal nome) e riduce ogni file alla stessa tabella. */
export interface ImportSource {
  /** Nome del foglio o della tabella; vuoto per CSV e QIF. */
  name: string;
  /** null se non ci sono le colonne "Data" e "Importo". */
  data: { csv: ParsedCsv; cols: ColumnMap } | null;
  qif?: QifResult;
}

/** UTF-8 se valido, altrimenti Windows-1252 (tipico degli estratti conto esportati da Excel o dalle banche). */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const fromSheets = (list: XlsxSheet[]): ImportSource[] => list.map((s) => ({ name: s.name, data: sheetToParsed(s.rows) }));

/** I lettori dei formati binari vengono caricati solo quando servono. */
export async function readImportFile(bytes: Uint8Array): Promise<ImportSource[]> {
  if (isXlsx(bytes)) {
    const odf = await import('./odf');
    return fromSheets(odf.odfKind(bytes) ? odf.readOdf(bytes) : await readXlsx(bytes));
  }
  if (isLegacyXls(bytes)) return fromSheets((await import('./xls')).readXls(bytes));
  const text = decode(bytes);
  if (isQif(text)) {
    const qif = parseQif(text);
    return [{ name: '', data: { csv: qif.csv, cols: qif.cols }, qif }];
  }
  const csv = parseCsv(text);
  const cols = detectColumns(csv.header);
  return [{ name: '', data: cols ? { csv, cols } : null }];
}
