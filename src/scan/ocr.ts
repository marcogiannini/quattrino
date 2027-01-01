/** Dalla foto alle scritte, con i modelli PP-OCRv6. Lo stesso procedimento dell'app Android (scan/Ocr.kt). */
import { isComplete, parseReceipt, type Receipt, type Word } from './parse';

/** Immagine RGBA, come la restituisce un canvas. */
export interface Img { w: number; h: number; px: Uint8ClampedArray }
export interface Out { data: Float32Array; dims: readonly number[] }
export type Net = (data: Float32Array, dims: number[]) => Promise<Out>;
export interface Model { det: Net; rec: Net; chars: readonly string[] }
export interface Timing { detect: number; read: number; boxes: number; passes: number }

/**
 * Quanto manca, da 0 a 1. Non si sa in anticipo se servirà un secondo passaggio: ogni fase occupa una parte
 * di ciò che resta, così la barra non torna mai indietro.
 */
export class Progress {
  private at = 0;
  constructor(private readonly report: (done: number) => void = () => undefined) {}
  /** Apre una fase che occupa `share` di ciò che resta; la funzione restituita ne segna l'avanzamento, da 0 a 1. */
  phase(share: number): (part: number) => void {
    const from = this.at;
    const size = (1 - from) * share;
    return (part) => {
      this.at = Math.max(this.at, from + size * Math.min(1, part));
      this.report(this.at);
    };
  }
}

/** Rettangolo inclinato: centro, asse lungo la scritta (ux, uy), larghezza e altezza. */
interface Box { cx: number; cy: number; ux: number; uy: number; w: number; h: number }
type Point = readonly [number, number];

function rotated({ w, h, px }: Img, times: number): Img {
  let r: Img = { w, h, px };
  for (let k = 0; k < times; k++) {
    const from = new Uint32Array(r.px.buffer, r.px.byteOffset, r.w * r.h);
    const to = new Uint32Array(r.w * r.h);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) to[x * r.h + (r.h - 1 - y)] = from[y * r.w + x]!;
    r = { w: r.h, h: r.w, px: new Uint8ClampedArray(to.buffer) };
  }
  return r;
}

/** Colore interpolato in un punto, scritto nei tre piani (blu, verde, rosso) di `out` come valore da -1 a 1. */
function sample(img: Img, fx: number, fy: number, out: Float32Array, at: number, plane: number): void {
  const x = Math.min(Math.max(fx, 0), img.w - 1);
  const y = Math.min(Math.max(fy, 0), img.h - 1);
  const x0 = x | 0;
  const y0 = y | 0;
  const a = x - x0;
  const b = y - y0;
  const p = (y0 * img.w + x0) * 4;
  const right = x0 + 1 < img.w ? 4 : 0;
  const down = y0 + 1 < img.h ? img.w * 4 : 0;
  const { px } = img;
  for (let c = 0; c < 3; c++) {
    const i = p + 2 - c;
    const top = px[i]! * (1 - a) + px[i + right]! * a;
    const bottom = px[i + down]! * (1 - a) + px[i + down + right]! * a;
    out[at + c * plane] = (top * (1 - b) + bottom * b) / 127.5 - 1;
  }
}

function hull(points: readonly Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Point[]): Point[] => {
    const s: Point[] = [];
    for (const q of list) {
      while (s.length >= 2) {
        const a = s[s.length - 2]!;
        const b = s[s.length - 1]!;
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        s.pop();
      }
      s.push(q);
    }
    s.pop();
    return s;
  };
  return [...half(p), ...half([...p].reverse())];
}

function minRect(h: readonly Point[]): Box | null {
  if (h.length < 3) return null;
  let best: Box | null = null;
  let area = Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!;
    const b = h[(i + 1) % h.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    let ux = (b[0] - a[0]) / len;
    let uy = (b[1] - a[1]) / len;
    // L'asse va sempre da sinistra a destra, entro 45° dall'orizzontale.
    if (Math.abs(ux) < Math.abs(uy)) [ux, uy] = [-uy, ux];
    if (ux < 0) [ux, uy] = [-ux, -uy];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * ux + y * uy;
      const v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const s = (u1 - u0) * (v1 - v0);
    if (s < area) {
      area = s;
      const u = (u0 + u1) / 2;
      const v = (v0 + v1) / 2;
      best = { cx: u * ux - v * uy, cy: u * uy + v * ux, ux, uy, w: u1 - u0, h: v1 - v0 };
    }
  }
  return best;
}

/** Metà larghezza e metà altezza del rettangolo dritto che contiene quello inclinato. */
const reach = (b: Box): [number, number] => [(Math.abs(b.ux) * b.w + Math.abs(b.uy) * b.h) / 2, (Math.abs(b.uy) * b.w + Math.abs(b.ux) * b.h) / 2];

function score(prob: Float32Array, w: number, h: number, b: Box): number {
  const [rx, ry] = reach(b);
  let sum = 0;
  let n = 0;
  for (let y = Math.max(0, Math.trunc(b.cy - ry)); y <= Math.min(h - 1, Math.ceil(b.cy + ry)); y++) {
    for (let x = Math.max(0, Math.trunc(b.cx - rx)); x <= Math.min(w - 1, Math.ceil(b.cx + rx)); x++) {
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx * b.ux + dy * b.uy) <= b.w / 2 + 0.5 && Math.abs(-dx * b.uy + dy * b.ux) <= b.h / 2 + 0.5) {
        sum += prob[y * w + x]!;
        n++;
      }
    }
  }
  return n ? sum / n : 0;
}

/** Le zone di testo: gruppi di punti sopra la soglia, ognuno chiuso nel rettangolo più piccolo e poi allargato. */
function boxes(prob: Float32Array, w: number, h: number): Box[] {
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (prob[y * w + x]! <= 0.3) continue;
      on[y * w + x] = 1;
      if (x + 1 < w) on[y * w + x + 1] = 1;
      if (y + 1 < h) on[(y + 1) * w + x] = 1;
      if (x + 1 < w && y + 1 < h) on[(y + 1) * w + x + 1] = 1;
    }
  }
  const out: Box[] = [];
  const stack = new Int32Array(w * h);
  for (let start = 0; start < on.length; start++) {
    if (!on[start]) continue;
    let n = 0;
    let count = 0;
    stack[n++] = start;
    on[start] = 0;
    // Per ogni riga bastano il primo e l'ultimo punto.
    const left = new Map<number, number>();
    const right = new Map<number, number>();
    while (n > 0) {
      const p = stack[--n]!;
      const x = p % w;
      const y = (p - x) / w;
      count++;
      left.set(y, Math.min(left.get(y) ?? x, x));
      right.set(y, Math.max(right.get(y) ?? x, x));
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const q = yy * w + xx;
          if (on[q]) {
            on[q] = 0;
            stack[n++] = q;
          }
        }
      }
    }
    if (count < 6) continue;
    const b = minRect(hull([...left, ...right].map(([y, x]) => [x, y] as const)));
    if (!b || Math.min(b.w, b.h) < 3 || score(prob, w, h, b) < 0.5) continue;
    const d = (b.w * b.h * 1.6) / (2 * (b.w + b.h));
    if (Math.min(b.w, b.h) + 2 * d >= 5) out.push({ ...b, w: b.w + 2 * d, h: b.h + 2 * d });
  }
  return out;
}

async function detect(m: Model, img: Img, side: number): Promise<Box[]> {
  // Le foto piccole si ingrandiscono, quelle grandi si riducono fino a `side`.
  const short = Math.min(img.w, img.h);
  const ratio = short < 736 ? 736 / short : Math.min(1, Math.max(side / Math.max(img.w, img.h), 736 / short));
  const w = Math.max(1, Math.round((img.w * ratio) / 32)) * 32;
  const h = Math.max(1, Math.round((img.h * ratio) / 32)) * 32;
  const data = new Float32Array(3 * w * h);
  const sx = img.w / w;
  const sy = img.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sample(img, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5, data, y * w + x, w * h);
  const { data: prob } = await m.det(data, [1, 3, h, w]);
  return boxes(prob, w, h).map((b) => ({ cx: b.cx * sx, cy: b.cy * sy, ux: b.ux, uy: b.uy, w: b.w * Math.hypot(b.ux * sx, b.uy * sy), h: b.h * Math.hypot(b.uy * sx, b.ux * sy) }));
}

async function readBox(m: Model, img: Img, b: Box): Promise<string> {
  const natural = Math.max(1, Math.ceil((48 * b.w) / b.h));
  // Larghezza su misura: riempire di vuoto le scritte corte costa tempo e non aiuta.
  const width = Math.min(3200, Math.ceil(Math.max(96, natural) / 16) * 16);
  const used = Math.min(natural, width);
  const data = new Float32Array(3 * 48 * width);
  for (let y = 0; y < 48; y++) {
    const v = ((y + 0.5) / 48 - 0.5) * b.h;
    for (let x = 0; x < used; x++) {
      const u = ((x + 0.5) / used - 0.5) * b.w;
      sample(img, b.cx + u * b.ux - v * b.uy, b.cy + u * b.uy + v * b.ux, data, y * width + x, 48 * width);
    }
  }
  const { data: o, dims } = await m.rec(data, [1, 3, 48, width]);
  const steps = dims[1]!;
  const n = dims[2]!;
  let s = '';
  let before = 0;
  let sum = 0;
  let count = 0;
  for (let t = 0; t < steps; t++) {
    let k = 0;
    const row = t * n;
    for (let i = 1; i < n; i++) if (o[row + i]! > o[row + k]!) k = i;
    if (k !== 0 && k !== before) {
      s += m.chars[k - 1] ?? ' ';
      sum += o[row + k]!;
      count++;
    }
    before = k;
  }
  return count > 0 && sum / count >= 0.5 ? s : '';
}

async function attempt(m: Model, img: Img, found: readonly Box[], today: string, time: Timing, progress: Progress): Promise<Receipt> {
  const t0 = performance.now();
  time.passes++;
  time.boxes = found.length;
  const words: Word[] = [];
  const step = progress.phase(0.85);
  // Una scritta lunga costa più di una corta.
  const total = found.reduce((n, b) => n + b.w / b.h, 0);
  let done = 0;
  for (const b of found) {
    const t = await readBox(m, img, b);
    const [rx, ry] = reach(b);
    if (t.trim()) words.push({ t, x0: b.cx - rx, y0: b.cy - ry, x1: b.cx + rx, y1: b.cy + ry });
    step((done += b.w / b.h) / total);
  }
  time.read += performance.now() - t0;
  return parseReceipt(words, today);
}

async function receipt(m: Model, photo: Img, side: number, today: string, time: Timing, progress: Progress): Promise<Receipt | null> {
  const t0 = performance.now();
  const searched = progress.phase(0.25);
  const found = await detect(m, photo, side);
  time.detect += performance.now() - t0;
  searched(1);
  if (!found.length) return null;
  // Scritte quasi tutte più alte che larghe: lo scontrino è di traverso, inutile leggerle così.
  const long = found.filter((b) => Math.max(b.w, b.h) > 2 * Math.min(b.w, b.h));
  const sideways = long.filter((b) => b.h > b.w).length > long.length * 0.6;
  let best: Receipt | null = null;
  // Dritta o di traverso; l'altro verso serve solo se non si riconosce nessuna parola nota.
  for (const turns of sideways ? [1, 3] : [0, 2]) {
    let at = found;
    let { w, h } = photo;
    for (let k = 0; k < turns; k++) {
      const height = h;
      at = at.map((b) => ({ cx: height - 1 - b.cy, cy: b.cx, ux: b.ux, uy: b.uy, w: b.h, h: b.w }));
      [w, h] = [h, w];
    }
    const r = await attempt(m, rotated(photo, turns), at, today, time, progress);
    if (!best || r.score > best.score) best = r;
    if (r.score >= 4) break;
  }
  return best;
}

/** Prima una ricerca veloce; se il totale non è sicuro, una più fine. */
export async function readReceipt(m: Model, photo: Img, today: string, time: Timing = { detect: 0, read: 0, boxes: 0, passes: 0 }, progress: Progress = new Progress()): Promise<Receipt | null> {
  const quick = await receipt(m, photo, 1280, today, time, progress);
  if ((quick && isComplete(quick)) || Math.max(photo.w, photo.h) <= 1400) return quick;
  // Con poca memoria la ricerca fine può non riuscire: resta il risultato della prima.
  const fine = await receipt(m, photo, 2000, today, time, progress).catch(() => null);
  if (!fine) return quick;
  return !quick || fine.sure || fine.score > quick.score ? fine : quick;
}
