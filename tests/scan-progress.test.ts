import { describe, expect, it } from 'vitest';
import { Progress, readReceipt, type Img, type Model } from '../src/scan/ocr';

/** Un modello finto: trova tre righe di testo e non ne legge nessuna, così servono tutti i passaggi. */
const model = (rows: number): Model => ({
  chars: ['A'],
  det: async (_, [, , h, w]) => {
    const data = new Float32Array(w! * h!);
    for (let r = 0; r < rows; r++) for (let y = 0; y < 20; y++) data.fill(1, (100 + r * 80 + y) * w! + 100, (100 + r * 80 + y) * w! + 300 + r * 100);
    return { data, dims: [1, 1, h!, w!] };
  },
  rec: async () => ({ data: new Float32Array([1, 0]), dims: [1, 1, 2] }),
});
const photo = (w: number, h: number): Img => ({ w, h, px: new Uint8ClampedArray(w * h * 4) });

async function follow(rows: number, img: Img) {
  const seen: number[] = [];
  const time = { detect: 0, read: 0, boxes: 0, passes: 0 };
  await readReceipt(model(rows), img, '2027-01-01', time, new Progress((n) => seen.push(n)));
  return { seen, time };
}

describe('avanzamento della lettura', () => {
  it('segue ogni scritta e non torna indietro, anche con più passaggi', async () => {
    const { seen, time } = await follow(3, photo(1000, 1500));
    expect(time).toMatchObject({ boxes: 3, passes: 4 });
    // Due ricerche e quattro passaggi da tre scritte.
    expect(seen).toHaveLength(14);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen.at(-1)).toBeLessThan(1);
  });
  it('senza scritte segna solo la ricerca', async () => {
    const { seen } = await follow(0, photo(800, 1000));
    expect(seen).toEqual([0.25]);
  });
});
