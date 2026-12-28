import type { ColumnMap, DateOrder, ParsedCsv } from './csvImport';
import { parseSignedAmount } from './csvImport';

/**
 * Importazione QIF (Quicken e programmi compatibili: GnuCash, HomeBank, Money Manager EX…).
 * Il file diventa una tabella come quella dei CSV: validazione, categorie, doppioni e anteprima sono gli stessi.
 */
export interface QifResult {
  csv: ParsedCsv;
  cols: ColumnMap;
  /** Conto di ogni riga (vuoto se il file non lo dice). */
  accounts: string[];
  /** Ordine delle date dedotto dal file; null se le date sono tutte ambigue. */
  dateOrder: DateOrder | null;
  skipped: { transfers: number; zero: number; investments: number };
}

export const isQif = (text: string): boolean => /^\uFEFF?\s*!(type|account|option|clear)\b/i.test(text);

const isZero = (s: string): boolean => /^[-+]?0+([.,]0*)?$/.test(s.trim());

/** Porta le varianti di Quicken ("1/15'26", "1/ 5/26", "12/31/98") a una data con l'anno completo. */
export function normalizeQifDate(raw: string): string {
  const s = raw.replace(/\s+/g, '');
  const m = /^(\d{1,2})[/.-](\d{1,2})(['/.-])(\d{1,4})$/.exec(s);
  if (!m) return s;
  let y = Number(m[4]);
  // L'apostrofo indica gli anni dal 2000; senza, due cifre alte sono del Novecento.
  if (m[4]!.length <= 2) y += m[3] !== "'" && y >= 70 ? 1900 : 2000;
  return `${m[1]}/${m[2]}/${y}`;
}

interface Split {
  category: string;
  memo: string;
  amount: string;
}

export function parseQif(input: string): QifResult {
  const rows: string[][] = [];
  const lines: number[] = [];
  const accounts: string[] = [];
  const skipped = { transfers: 0, zero: 0, investments: 0 };
  let first = 0;
  let second = 0;

  let section: 'tx' | 'account' | 'invest' | 'other' = 'other';
  let account = '';
  let fields = new Map<string, string>();
  let splits: Split[] = [];
  let start = 0;

  const isTransfer = (c: string): boolean => /^\[.*\]/.test(c);
  const add = (date: string, amount: string, category: string, note: string) => {
    if (isTransfer(category)) skipped.transfers++;
    else if (isZero(amount)) skipped.zero++;
    else {
      rows.push([date, amount, category, note]);
      lines.push(start);
      accounts.push(account);
    }
  };
  const flush = () => {
    if (fields.size === 0 && splits.length === 0) return;
    if (section === 'account') account = (fields.get('N') ?? '').trim();
    else if (section === 'invest') skipped.investments++;
    else if (section === 'tx') {
      const date = normalizeQifDate(fields.get('D') ?? '');
      const d = /^(\d{1,2})\/(\d{1,2})\//.exec(date);
      if (d) {
        first = Math.max(first, Number(d[1]));
        second = Math.max(second, Number(d[2]));
      }
      const amount = fields.get('T') ?? fields.get('U') ?? '';
      const payee = fields.get('P') ?? '';
      const note = (memo: string) => [payee, memo].filter((x, i, a) => x !== '' && a.indexOf(x) === i).join(' — ');
      const memo = fields.get('M') ?? '';
      // Si divide solo se le parti fanno il totale: altrimenti si tiene il movimento intero.
      const cents = (s: string): number => {
        if (isZero(s)) return 0;
        const a = parseSignedAmount(s);
        return a ? (a.negative ? -a.cents : a.cents) : NaN;
      };
      if (splits.length > 0 && splits.reduce((s, x) => s + cents(x.amount), 0) === cents(amount)) {
        for (const s of splits) add(date, s.amount, s.category, note(s.memo || memo));
      } else add(date, amount, fields.get('L') ?? splits[0]?.category ?? '', note(memo));
    }
    fields = new Map();
    splits = [];
  };

  input.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '') return;
    if (line[0] === '!') {
      flush();
      const h = line.slice(1).toLowerCase();
      if (/^account\b/.test(h)) section = 'account';
      else if (/^type:\s*(bank|cash|ccard|oth [al])\b/.test(h)) section = 'tx';
      else if (/^type:\s*(invst|port)\b/.test(h)) section = 'invest';
      else if (/^type:/.test(h)) section = 'other';
      return;
    }
    if (line === '^') return flush();
    if (fields.size === 0 && splits.length === 0) start = i + 1;
    const code = line[0]!;
    const value = line.slice(1).trim();
    if (code === 'S') splits.push({ category: value, memo: '', amount: '' });
    else if (code === 'E' && splits.length > 0) splits[splits.length - 1]!.memo = value;
    else if (code === '$' && splits.length > 0) splits[splits.length - 1]!.amount = value;
    else if (!fields.has(code)) fields.set(code, value);
  });
  flush();

  return {
    csv: { delimiter: '', header: ['Data', 'Importo', 'Categoria', 'Nota'], rows, lines },
    cols: { date: 0, amount: 1, category: 2, note: 3, type: null, payment: null },
    accounts,
    dateOrder: first > 12 ? 'dmy' : second > 12 ? 'mdy' : null,
    skipped,
  };
}

/** Usa il nome del conto come nota nelle righe che non ne hanno una. */
export function withAccountNotes(q: QifResult): ParsedCsv {
  return { ...q.csv, rows: q.csv.rows.map((r, i) => (r[3] === '' ? [r[0]!, r[1]!, r[2]!, q.accounts[i]!.slice(0, 200)] : r)) };
}
