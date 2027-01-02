/** Regole per ricavare importo, data, pagamento e negozio dalle scritte. Le stesse dell'app Android (scan/Parse.kt). */

export interface Word { t: string; x0: number; y0: number; x1: number; y1: number }

export interface Receipt {
  total: number | null;
  /** Almeno due righe indicano lo stesso totale. */
  sure: boolean;
  candidates: number[];
  date: string | null;
  pay: 'card' | 'cash' | null;
  shop: string | null;
  score: number;
  /** Ricevuta del solo POS. */
  slip: boolean;
  /** Pagamento non riuscito o annullato. */
  refused: boolean;
}

/** Rileggere la foto non aggiungerebbe nulla: su una ricevuta POS l'importo compare una volta sola. */
export const isComplete = (r: Receipt): boolean => r.sure || (r.slip && r.total !== null);

function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let p = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const q = d[j]!;
      d[j] = Math.min(q + 1, d[j - 1]! + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = q;
    }
  }
  return d[b.length]!;
}

const norm = (s: string): string => s.toUpperCase().normalize('NFD').replace(/[^A-Z0-9 ]/g, '').replace(/ +/g, ' ').trim();

/** Cerca `key` nella riga tollerando qualche lettera sbagliata. */
function like(line: string, key: string, tol: number): boolean {
  const l = norm(line).replaceAll(' ', '');
  const k = key.replaceAll(' ', '');
  const limit = Math.trunc(k.length * tol);
  for (let i = 0; i <= Math.max(0, l.length - k.length + 2); i++) {
    for (let n = k.length - 1; n <= k.length + 1; n++) if (lev(l.slice(i, i + n), k) <= limit) return true;
  }
  return false;
}

function rows(words: readonly Word[]): string[] {
  if (!words.length) return [];
  const h = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b)[words.length >> 1]!;
  const mid = (w: Word) => (w.y0 + w.y1) / 2;
  const out: Word[][] = [];
  for (const w of [...words].sort((a, b) => a.x0 - b.x0)) {
    let row: Word[] | undefined;
    let best = Infinity;
    for (const q of out) {
      const l = q[q.length - 1]!;
      if (w.x0 < l.x1 - h) continue;
      // Si segue la pendenza della riga, per le foto un po' storte.
      const slope = q.length > 2 ? (mid(l) - mid(q[0]!)) / Math.max(1, l.x0 - q[0]!.x0) : 0;
      const d = Math.abs(mid(l) + slope * (w.x0 - l.x0) - mid(w));
      if (d < h * 0.6 && d < best) {
        best = d;
        row = q;
      }
    }
    if (row) row.push(w);
    else out.push([w]);
  }
  return out
    .map((r) => ({ t: r.map((w) => w.t).join(' '), y: r.reduce((n, w) => n + mid(w), 0) / r.length }))
    .sort((a, b) => a.y - b.y)
    .map((r) => r.t);
}

const AMOUNT = /(?<![\d.,\-/:])(\d{1,3}(?:[.]\d{3})+|\d{1,5})[.,](\d{2})(?![\d%.,\-/]|\s*%)/g;
const DATE = /(?<!\d)(\d{2})\s*[-/.]?\s*(\d{2})\s*[-/.]\s*(20\d{2}|\d{2}(?!\d))/;
const NOT_SHOP = /P\.? ?IVA|TEL|^VIA |^PIAZZA /i;
const TOTAL = /^TOTALE\b/;
const NOT_TOTAL = /SCONT|RISPARM|ARTICOL|PEZZI|PUNTI|IVA|IMPONIBIL|PARZIAL/;
const CARD = /^(CARTA|CARTE|BANCOMAT|PAGOBANCOMAT|MASTERCARD|VISA|MAESTRO|BANCONOTA ELETTR|POS|SATISPAY)\b/;
const CASH = /^CONTANT[IE]\b/;
const SLIP = [/TRANSAZIONE/, /^ACQUISTO/, /\bSTAN\b/, /\bTML\b|\bTID\b/, /^AIIC\b/, /^AUT ?\d|\bAUT\b/, /BANCOMAT|MASTERCARD|\bVISA\b|MAESTRO/];
const SLIP_AMOUNT = /^(IMPORTO|TOTALE|EURO?)\b/;
// Pagamento non riuscito o annullato: non è una spesa.
const REFUSED = /NEGATA|RIFIUTATA|NON ESEGUITA|NON AUTORIZZATA|ANNULLATA|STORNO/;

const amounts = (t: string): number[] =>
  [...t.replace(/(\d)\s*([.,])\s*(\d)/g, '$1$2$3').matchAll(AMOUNT)].map((m) => Number(m[1]!.replaceAll('.', '')) * 100 + Number(m[2]));
const last = (t: string): number | undefined => amounts(t).at(-1);
const count = (v: readonly number[], x: number): number => v.filter((y) => y === x).length;
const distinct = (v: readonly number[]): number[] => [...new Set(v)];

function winner(v: readonly number[]): number | null {
  let best: number | null = null;
  for (const x of distinct(v)) if (best === null || count(v, x) > count(v, best)) best = x;
  return best;
}
function agreed(v: readonly number[]): boolean {
  const w = winner(v);
  return w !== null && count(v, w) >= 2 && !distinct(v).some((x) => x !== w && count(v, x) === count(v, w));
}

function readDate(l: string, today: string): string | null {
  const m = DATE.exec(l);
  if (!m) return null;
  const iso = `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso <= today && iso > '2015' ? iso : null;
}

/**
 * Le righe d'intestazione, senza le scritte che stanno di fianco allo scontrino (tastiera, fogli, confezioni):
 * si tiene solo ciò che è in colonna con "Documento commerciale", più mezza larghezza per lato.
 */
function header(words: readonly Word[]): string[] {
  const isTitle = (l: string) => like(l, 'DOCUMENTO COMMERCIALE', 0.35) || like(l, 'DI VENDITA O PRESTAZIONE', 0.35);
  const titles = words.filter((w) => isTitle(w.t));
  const x0 = Math.min(...titles.map((w) => w.x0));
  const x1 = Math.max(...titles.map((w) => w.x1));
  const margin = (x1 - x0) / 2;
  const t = rows(titles.length ? words.filter((w) => w.x1 > x0 - margin && w.x0 < x1 + margin) : words);
  const end = t.findIndex((l) => isTitle(l) || like(l, 'DESCRIZIONE', 0.25));
  return t.slice(0, Math.max(0, end));
}

const isShop = (l: string): boolean => norm(l).replace(/[^A-Z]/g, '').length >= 4 && !NOT_SHOP.test(l);

export function parseReceipt(words: readonly Word[], today: string): Receipt {
  const t = rows(words);
  const n = t.map(norm);
  const find = (k: string, tol = 0.25) => t.findIndex((l) => like(l, k, tol));
  const value = (i: number) => (i < 0 ? 0 : (last(t[i]!) ?? 0));
  const iTot = find('TOTALE COMPLESSIVO');
  const iE = find('PAGAMENTO ELETTRONICO');
  const iC = find('PAGAMENTO CONTANTE');
  const change = find('RESTO', 0) >= 0;
  const strict = [value(find('TOTALE COMPLESSIVO', 0.3)), value(find('IMPORTO PAGATO')), value(iE), change ? 0 : value(iC)].filter((x) => x > 0);
  // Diverse catene scrivono solo "TOTALE" e "Carta" o "Contanti": valgono se le righe del modello standard non bastano.
  const loose = t
    .filter((_, i) => (TOTAL.test(n[i]!) && !NOT_TOTAL.test(n[i]!)) || CARD.test(n[i]!) || (!change && CASH.test(n[i]!)))
    .map((l) => last(l) ?? 0)
    .filter((x) => x > 0);
  const votes = agreed(strict) ? strict : [...strict, ...loose];
  const sure = agreed(votes);
  let date: string | null = null;
  for (const l of t) if ((date = readDate(l, today))) break;

  // Alcune casse stampano sempre le due righe, con 0,00 su quella non usata.
  const used = (i: number) => i >= 0 && last(t[i]!) !== 0;
  const paid = (r: RegExp) => t.some((l, i) => r.test(n[i]!) && amounts(l).some((x) => x > 0));
  let pay: Receipt['pay'] = null;
  if (used(iE) !== used(iC)) pay = used(iE) ? 'card' : 'cash';
  else if (paid(CARD) !== paid(CASH)) pay = paid(CARD) ? 'card' : 'cash';

  const doc = find('DOCUMENTO COMMERCIALE');
  if (doc < 0 && find('DI VENDITA O PRESTAZIONE') < 0 && !sure && SLIP.filter((r) => n.some((l) => r.test(l))).length >= 3) {
    const refused = n.some((l) => REFUSED.test(l));
    const found = refused ? [] : distinct(t.filter((_, i) => SLIP_AMOUNT.test(n[i]!)).map((l) => last(l) ?? 0).filter((x) => x > 0));
    // Il negozio sta sotto "ACQUISTO"; sopra ci sono la banca e il circuito.
    const shop = t.slice(n.findIndex((l) => l.startsWith('ACQUISTO')) + 1).find(isShop) ?? null;
    return { total: found.length === 1 ? found[0]! : null, sure: false, candidates: found, date, pay: 'card', shop, score: 8, slip: true, refused };
  }
  const shop = header(words).find(isShop) ?? null;
  const keys = ['TOTALE COMPLESSIVO', 'IMPORTO PAGATO', 'DOCUMENTO COMMERCIALE', 'DI CUI IVA', 'DESCRIZIONE'].filter((k) => find(k) >= 0).length;
  const score = keys * 2 + (sure ? 5 : 0) + (date ? 2 : 0) + (pay ? 1 : 0) + (doc >= 0 && iTot > doc ? 6 : 0);
  return { total: winner(votes), sure, candidates: distinct(votes), date, pay, shop, score, slip: false, refused: false };
}
