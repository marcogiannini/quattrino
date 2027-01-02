import { describe, expect, it } from 'vitest';
import { isComplete, parseReceipt } from '../src/scan/parse';

/** Scontrini inventati, gli stessi casi dell'app Android (ScanTest.kt). */
const read = (...lines: string[]) => parseReceipt(lines.map((t, i) => ({ t, x0: 0, y0: i * 20, x1: 300, y1: i * 20 + 14 })), '2026-12-29');

describe('lettura degli scontrini', () => {
  it('documento commerciale', () => {
    const r = read('BAR ESEMPIO', 'VIA INVENTATA 1', 'DOCUMENTO COMMERCIALE', 'DESCRIZIONE IVA PREZZO', 'Caffe 10% 1,20', 'TOTALE COMPLESSIV0 6,50', 'di cui IVA 0,59', 'Pagamento contante 0,00', 'Pagamento elettronico 6,50', 'Importo pagato 6,50', '28-12-2026 09:14');
    expect(r).toMatchObject({ total: 650, sure: true, date: '2026-12-28', pay: 'card', shop: 'BAR ESEMPIO' });
  });
  it('il resto non è il totale', () => {
    expect(read('NEGOZIO', 'DOCUMENTO COMMERCIALE', 'TOTALE COMPLESSIVO 12,30', 'Pagamento contante 20,00', 'Resto 7,70', 'Importo pagato 12,30')).toMatchObject({ total: 1230, sure: true, pay: 'cash' });
    expect(read('NEGOZIO', 'DOCUMENTO COMMERCIALE', 'TOTALE 12,30', 'Contanti 20,00', 'Resto 7,70')).toMatchObject({ total: 1230, sure: false, pay: 'cash' });
  });
  it('catene con il solo «TOTALE»', () => {
    expect(read('CATENA', 'DOCUMENTO COMMERCIALE', 'TOTALE 19.11', 'Carta 19,11', 'TOTALE SCONTI 3,00', 'TOTALE 3.45 15.66 19,11')).toMatchObject({ total: 1911, sure: true, pay: 'card' });
  });
  it('ricevuta del POS, riuscita o negata', () => {
    const slip = ['BANCA', 'ACQUISTO', 'CAFFETTERIA PROVA', 'PIAZZA INVENTATA,4', 'A.I.I.C. 00000000001', 'DATA 29/12/26 ORA 11:53', 'TML 40000000 STAN 000001', 'BANCOMAT C-Less', 'IMPORTO € 26,00'];
    const r = read(...slip, 'TRANSAZIONE ESEGUITA');
    expect(r).toMatchObject({ total: 2600, sure: false, date: '2026-12-29', pay: 'card', shop: 'CAFFETTERIA PROVA' });
    expect(isComplete(r)).toBe(true);
    expect(read(...slip, 'TRANSAZIONE NEGATA')).toMatchObject({ total: null, refused: true });
  });
  it('il negozio non si prende dalle scritte di fianco allo scontrino', () => {
    const w = (t: string, x0: number, x1: number, y: number) => ({ t, x0, x1, y0: y, y1: y + 14 });
    const r = parseReceipt([w('Delete', 320, 370, 10), w('Home', 355, 400, 100), w('NEGOZIO ESEMPIO SRL', 640, 895, 104), w('VIA INVENTATA 1', 665, 868, 130), w('DOCUMENTO COMMERCIALE', 685, 868, 160), w('Enter', 200, 260, 190)], '2026-12-29');
    expect(r.shop).toBe('NEGOZIO ESEMPIO SRL');
  });
});
