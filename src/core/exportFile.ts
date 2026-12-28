import type { TFn } from '../i18n';
import { transactionsToCsv } from './backup';
import { exportTable } from './exportTable';
import type { Category, Person, Transaction } from './types';
import { transactionsToXlsx } from './xlsxExport';

/** Formati in cui si esportano i movimenti: ognuno si può reimportare. */
export const TX_FORMATS = ['csv', 'xlsx', 'xls', 'ods', 'odt'] as const;
export type TxFormat = (typeof TX_FORMATS)[number];

export async function exportTransactions(
  format: TxFormat,
  txs: readonly Transaction[],
  categories: readonly Category[],
  t: TFn,
  people: readonly Person[] = [],
): Promise<{ data: string | Uint8Array; mime: string }> {
  if (format === 'csv') return { data: transactionsToCsv(txs, categories, t, people), mime: 'text/csv;charset=utf-8' };
  if (format === 'xlsx') return { data: transactionsToXlsx(txs, categories, t, people), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  const table = exportTable(txs, categories, t, people);
  if (format === 'xls') return { data: (await import('./xls')).tableToXls(table), mime: 'application/vnd.ms-excel' };
  const { tableToOdf, ODF_MIME } = await import('./odf');
  return { data: tableToOdf(format, table), mime: ODF_MIME[format] };
}
