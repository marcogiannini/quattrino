/** Importo massimo accettato: 999.999.999,99 */
export const MAX_CENTS = 99_999_999_999;

/**
 * Importo digitato a mano: virgola e punto servono solo per i decimali, le migliaia non si scrivono.
 * Accetta "12", "12,5", "12.50", "1234,56". Restituisce null se non è un importo valido e positivo.
 */
export function parseAmountToCents(input: string): number | null {
  const s = input.replace(/\s/g, '').replace(/[€$£]/g, '');
  const m = /^(\d{1,12})(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

/**
 * Importo letto da un file di banca o di un altro programma, dove le migliaia possono esserci:
 * "1.234,56", "1,234.56", "1.234" (= mille duecento trentaquattro). Null se non valido o non positivo.
 */
export function parseFileAmountToCents(input: string): number | null {
  let s = input.trim().replace(/\s/g, '').replace(/[€$£]/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string;
  let decPart = '';

  if (lastComma !== -1 && lastDot !== -1) {
    // Entrambi presenti: l'ultimo è il separatore decimale.
    const decIdx = Math.max(lastComma, lastDot);
    intPart = s.slice(0, decIdx).replace(/[.,]/g, '');
    decPart = s.slice(decIdx + 1);
  } else if (lastComma !== -1) {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    intPart = s.slice(0, lastComma);
    decPart = s.slice(lastComma + 1);
  } else if (lastDot !== -1) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      intPart = s.replace(/\./g, ''); // separatore delle migliaia
    } else {
      if ((s.match(/\./g) ?? []).length > 1) return null;
      intPart = s.slice(0, lastDot);
      decPart = s.slice(lastDot + 1);
    }
  } else {
    intPart = s;
  }

  if (!/^\d+$/.test(intPart) || (decPart !== '' && !/^\d{1,2}$/.test(decPart))) return null;
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

export function formatCents(cents: number, currency = 'EUR', locale = 'it-IT'): string {
  // Il punto delle migliaia anche sotto diecimila, che in italiano e spagnolo di norma non si mette: come nell'app Android.
  return new Intl.NumberFormat(locale, { style: 'currency', currency, useGrouping: 'always' as unknown as boolean }).format(cents / 100);
}

/** Testo per un campo di input (senza simbolo di valuta): 1250 -> "12,50". */
export function centsToInput(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}
