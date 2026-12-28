import type { ExportTable } from './exportTable';
import { MAX_IMPORT_ROWS } from './csvImport';
import { XlsxError, type XlsxCell, type XlsxSheet } from './xlsxImport';

/**
 * Vecchio formato Excel 97-2003 (.xls), senza librerie: un contenitore OLE2 con dentro il flusso
 * "Workbook" in BIFF8. Si leggono e scrivono solo i valori delle celle. Il file letto è non fidato:
 * ogni accesso fuori dai limiti e ogni catena di settori troppo lunga lo fa rifiutare.
 */

const END = 0xfffffffe;
const FREE = 0xffffffff;
const SECTOR = 512;
const MAX_COLUMNS = 100;

// ---------------------------------------------------------------- scrittura

class Bytes {
  private buf = new Uint8Array(1 << 14);
  private dv = new DataView(this.buf.buffer);
  length = 0;
  private room(n: number): number {
    if (this.length + n > this.buf.length) {
      const next = new Uint8Array(Math.max(this.buf.length * 2, this.length + n));
      next.set(this.buf);
      this.buf = next;
      this.dv = new DataView(next.buffer);
    }
    const at = this.length;
    this.length += n;
    return at;
  }
  u8(...v: number[]): this {
    for (const x of v) {
      const at = this.room(1); // prima lo spazio: può sostituire il buffer
      this.dv.setUint8(at, x);
    }
    return this;
  }
  u16(...v: number[]): this {
    for (const x of v) {
      const at = this.room(2); // prima lo spazio: può sostituire il buffer
      this.dv.setUint16(at, x, true);
    }
    return this;
  }
  u32(...v: number[]): this {
    for (const x of v) {
      const at = this.room(4); // prima lo spazio: può sostituire il buffer
      this.dv.setUint32(at, x, true);
    }
    return this;
  }
  f64(v: number): this {
    const at = this.room(8);
    this.dv.setFloat64(at, v, true);
    return this;
  }
  text(s: string): this {
    for (let i = 0; i < s.length; i++) this.u16(s.charCodeAt(i));
    return this;
  }
  raw(b: Uint8Array): this {
    const at = this.room(b.length);
    this.buf.set(b, at);
    return this;
  }
  record(type: number, body: Bytes): this {
    return this.u16(type, body.length).raw(body.done());
  }
  patch32(at: number, v: number): void {
    this.dv.setUint32(at, v, true);
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}
const b = () => new Bytes();

const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** Un foglio .xls contiene al massimo 65.536 righe: oltre, si continua su un altro foglio. */
export const XLS_SHEET_ROWS = 65_535;
const XF = { text: 15, date: 16, amount: 17, bold: 18 };

export function tableToXls(table: ExportTable, sheetRows = XLS_SHEET_ROWS): Uint8Array {
  const strings = new Map<string, number>();
  let used = 0;
  const sst = (s: string): number => {
    used++;
    let i = strings.get(s);
    if (i === undefined) strings.set(s, (i = strings.size));
    return i;
  };
  const parts: ExportTable['rows'][] = [];
  for (let i = 0; i === 0 || i < table.rows.length; i += sheetRows) parts.push(table.rows.slice(i, i + sheetRows));

  const sheets = parts.map((rows, n) => {
    const s = b();
    s.record(0x0809, b().u16(0x0600, 0x0010, 0x0dbb, 0x07cc).u32(0xc1, 6));
    table.widths.forEach((w, i) => s.record(0x007d, b().u16(i, i, w * 256, XF.text, 0, 0)));
    s.record(0x0200, b().u32(0, rows.length + 1).u16(0, table.header.length, 0));
    table.header.forEach((h, c) => s.record(0x00fd, b().u16(0, c, XF.bold).u32(sst(h))));
    rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (typeof cell === 'string') {
          if (cell !== '') s.record(0x00fd, b().u16(r + 1, c, XF.text).u32(sst(cell)));
        } else if ('date' in cell) s.record(0x0203, b().u16(r + 1, c, XF.date).f64(serial(cell.date)));
        else s.record(0x0203, b().u16(r + 1, c, XF.amount).f64(cell.cents / 100));
      }),
    );
    s.record(0x023e, b().u16(n === 0 ? 0x06b6 : 0x00b6, 0, 0).u32(0x40).u16(0, 0).u32(0));
    s.record(0x000a, b());
    return s.done();
  });

  const w = b();
  w.record(0x0809, b().u16(0x0600, 0x0005, 0x0dbb, 0x07cc).u32(0xc1, 6));
  w.record(0x0042, b().u16(0x04b0));
  w.record(0x003d, b().u16(0x168, 0x10e, 0x5c40, 0x3abe, 0x38, 0, 0, 1, 0x258));
  w.record(0x0022, b().u16(0));
  // Il carattere numero 4 non esiste nel formato: il quinto scritto (grassetto) ha indice 5.
  for (const weight of [400, 400, 400, 400, 700]) w.record(0x0031, b().u16(220, weight === 700 ? 1 : 0, 0x7fff, weight, 0).u8(0, 0, 0, 0, 7, 1).text('Calibri'));
  const xf = (font: number, format: number, style: boolean) => w.record(0x00e0, b().u16(font, format, style ? 0xfff5 : 1).u8(0x20, 0, 0, style ? 0xf4 : 0xfc).u32(0, 0).u16(0x20c0));
  for (let i = 0; i < 15; i++) xf(0, 0, true);
  xf(0, 0, false);
  xf(0, 14, false);
  xf(0, 4, false);
  xf(5, 0, false);
  w.record(0x0293, b().u16(0x8000).u8(0, 0xff));
  const offsets = sheets.map((_, i) => {
    const name = i === 0 ? 'Quattrino' : `Quattrino ${i + 1}`;
    const at = w.length + 4;
    w.record(0x0085, b().u32(0).u8(0, 0, name.length, 1).text(name));
    return at;
  });
  // Tabella dei testi: ogni testo sta intero in un record, quelli in più vanno nei CONTINUE.
  let chunk = b().u32(used, strings.size);
  let type = 0x00fc;
  for (const s of strings.keys()) {
    if (chunk.length + 3 + s.length * 2 > 8224) {
      w.record(type, chunk);
      type = 0x003c;
      chunk = b();
    }
    chunk.u16(s.length).u8(1).text(s);
  }
  w.record(type, chunk);
  w.record(0x000a, b());
  sheets.forEach((s, i) => {
    w.patch32(offsets[i]!, w.length);
    w.raw(s);
  });
  return container(w.done());
}

/** Contenitore OLE2 con il solo flusso "Workbook": settori dei dati, poi cartella, FAT e DIFAT. */
function container(stream: Uint8Array): Uint8Array {
  // Sotto i 4096 byte servirebbe la "mini FAT": si riempie di zeri, che dopo l'ultimo EOF non contano.
  const size = Math.max(4096, stream.length);
  const data = Math.ceil(size / SECTOR);
  let fat = 1;
  let difat = 0;
  for (;;) {
    const f = Math.ceil((data + 1 + fat + difat) / 128);
    const d = Math.ceil(Math.max(0, f - 109) / 127);
    if (f === fat && d === difat) break;
    fat = f;
    difat = d;
  }
  const dir = data;
  const fat0 = data + 1;
  const difat0 = fat0 + fat;
  const o = b();
  o.u8(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1).u32(0, 0, 0, 0).u16(0x3e, 3, 0xfffe, 9, 6, 0, 0, 0);
  o.u32(0, fat, dir, 0, 4096, END, 0, difat ? difat0 : END, difat);
  for (let i = 0; i < 109; i++) o.u32(i < fat ? fat0 + i : FREE);
  o.raw(stream).raw(new Uint8Array(data * SECTOR - stream.length));
  const entry = (name: string, type: number, child: number, start: number, len: number) => {
    const e = b().text(name);
    e.raw(new Uint8Array(64 - e.length));
    e.u16(name ? name.length * 2 + 2 : 0).u8(type, 1).u32(FREE, FREE, child);
    e.raw(new Uint8Array(36)).u32(start, len, 0);
    o.raw(e.done());
  };
  entry('Root Entry', 5, 1, END, 0);
  entry('Workbook', 2, FREE, 0, size);
  entry('', 0, FREE, 0, 0);
  entry('', 0, FREE, 0, 0);
  for (let i = 0; i < fat * 128; i++) {
    if (i < data - 1) o.u32(i + 1);
    else if (i === data - 1 || i === dir) o.u32(END);
    else if (i < difat0) o.u32(0xfffffffd);
    else if (i < difat0 + difat) o.u32(0xfffffffc);
    else o.u32(FREE);
  }
  for (let d = 0; d < difat; d++) {
    for (let i = 0; i < 127; i++) {
      const n = 109 + d * 127 + i;
      o.u32(n < fat ? fat0 + n : FREE);
    }
    o.u32(d < difat - 1 ? difat0 + d + 1 : END);
  }
  return o.done();
}

// ------------------------------------------------------------------ lettura

const bad = (): never => {
  throw new XlsxError('invalid');
};

function workbookStream(file: Uint8Array): Uint8Array {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const size = 1 << dv.getUint16(30, true);
  if (size !== 512 && size !== 4096) bad();
  const count = Math.ceil(file.length / size);
  const at = (sector: number): number => (sector + 1) * size;
  const chain = (start: number, next: (s: number) => number): number[] => {
    const out: number[] = [];
    for (let s = start; s < 0xfffffffa; s = next(s)) {
      if (out.length > count * 64) bad();
      out.push(s);
    }
    return out;
  };
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) fatSectors.push(dv.getUint32(76 + i * 4, true));
  const per = size / 4;
  for (const s of chain(dv.getUint32(68, true), (x) => dv.getUint32(at(x) + size - 4, true))) {
    for (let i = 0; i < per - 1; i++) fatSectors.push(dv.getUint32(at(s) + i * 4, true));
  }
  const next = (s: number): number => dv.getUint32(at(fatSectors[Math.floor(s / per)] ?? bad()) + (s % per) * 4, true);
  const read = (start: number, len?: number): Uint8Array => {
    const sectors = chain(start, next);
    if (sectors.length > count) bad();
    const out = new Uint8Array(sectors.length * size);
    sectors.forEach((s, i) => out.set(file.subarray(at(s), at(s) + size), i * size));
    if (len !== undefined && len > out.length) bad();
    return len === undefined ? out : out.subarray(0, len);
  };

  const dir = read(dv.getUint32(48, true));
  const dd = new DataView(dir.buffer);
  const find = (name: string): number | null => {
    for (let p = 0; p + 128 <= dir.length; p += 128) {
      const n = dd.getUint16(p + 64, true) / 2 - 1;
      if (n !== name.length || dir[p + 66] !== 2) continue;
      let s = '';
      for (let i = 0; i < n; i++) s += String.fromCharCode(dd.getUint16(p + i * 2, true));
      if (s.toLowerCase() === name) return p;
    }
    return null;
  };
  const p = find('workbook');
  if (p === null) {
    // "Book" è Excel 5/95: codifiche e record diversi, si chiede di risalvarlo.
    if (find('book') !== null) throw new XlsxError('xls-old');
    return bad();
  }
  const start = dd.getUint32(p + 116, true);
  const len = dd.getUint32(p + 120, true);
  if (len >= dv.getUint32(56, true)) return read(start, len);
  // Flussi piccoli: settori da 64 byte dentro il flusso della cartella principale.
  const mini = read(dd.getUint32(116, true));
  const mf = read(dv.getUint32(60, true));
  const md = new DataView(mf.buffer);
  const parts = chain(start, (s) => md.getUint32(s * 4, true));
  if (len > parts.length * 64) bad();
  const out = new Uint8Array(parts.length * 64);
  parts.forEach((s, i) => out.set(mini.subarray(s * 64, s * 64 + 64), i * 64));
  return out.subarray(0, len);
}

/** Lettore di testi BIFF8 che attraversa i record CONTINUE. */
class Strings {
  private seg = 0;
  private pos = 0;
  constructor(private readonly segs: Uint8Array[]) {}
  private byte(): number {
    while (this.pos >= (this.segs[this.seg] ?? bad()).length) {
      this.seg++;
      this.pos = 0;
    }
    return this.segs[this.seg]![this.pos++]!;
  }
  num(n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) v += this.byte() * 256 ** i;
    return v;
  }
  read(lengthBytes: 1 | 2): string {
    const len = this.num(lengthBytes);
    let flags = this.byte();
    const runs = flags & 8 ? this.num(2) : 0;
    const ext = flags & 4 ? this.num(4) : 0;
    let s = '';
    for (let i = 0; i < len; i++) {
      // Se il testo prosegue nel record successivo, questo ricomincia con un nuovo byte di codifica.
      if (this.pos >= this.segs[this.seg]!.length) flags = (flags & 0xfe) | (this.byte() & 1);
      s += String.fromCharCode(flags & 1 ? this.num(2) : this.byte());
    }
    for (let i = 0; i < runs * 4 + ext; i++) this.byte();
    return s;
  }
}

function rk(v: number): number {
  let n: number;
  if (v & 2) n = (v | 0) >> 2;
  else {
    const d = new DataView(new ArrayBuffer(8));
    d.setUint32(4, (v & 0xfffffffc) >>> 0, true);
    n = d.getFloat64(0, true);
  }
  return v & 1 ? n / 100 : n;
}

const isDateFormat = (code: string): boolean => /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));

export function readXls(file: Uint8Array): XlsxSheet[] {
  try {
    const data = workbookStream(file);
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const formats = new Map<number, string>();
    const xfs: number[] = [];
    const found: { name: string; at: number }[] = [];
    let sst: string[] = [];
    let base = Date.UTC(1899, 11, 30);

    /** Scorre i record fino al primo EOF; `body` comprende gli eventuali CONTINUE. */
    const scan = (from: number, visit: (type: number, p: number, len: number, segs: () => Uint8Array[]) => void) => {
      let p = from;
      for (;;) {
        const type = dv.getUint16(p, true);
        const len = dv.getUint16(p + 2, true);
        const start = p + 4;
        p = start + len;
        if (p > data.length) bad();
        if (type === 0x000a) return;
        visit(type, start, len, () => {
          const segs = [data.subarray(start, start + len)];
          for (let q = start + len; q + 4 <= data.length && dv.getUint16(q, true) === 0x003c; ) {
            const n = dv.getUint16(q + 2, true);
            segs.push(data.subarray(q + 4, q + 4 + n));
            q += 4 + n;
          }
          return segs;
        });
      }
    };

    if (dv.getUint16(0, true) !== 0x0809) bad();
    if (dv.getUint16(4, true) !== 0x0600) throw new XlsxError('xls-old');
    scan(0, (type, p, len, segs) => {
      if (type === 0x002f) bad(); // protetto da password
      else if (type === 0x0022 && dv.getUint16(p, true) === 1) base = Date.UTC(1904, 0, 1);
      else if (type === 0x041e) formats.set(dv.getUint16(p, true), new Strings([data.subarray(p + 2, p + len)]).read(2));
      else if (type === 0x00e0) xfs.push(dv.getUint16(p + 2, true));
      else if (type === 0x0085 && data[p + 5] === 0) found.push({ at: dv.getUint32(p, true), name: new Strings([data.subarray(p + 6, p + len)]).read(1) });
      else if (type === 0x00fc) {
        const r = new Strings(segs());
        r.num(4);
        const n = r.num(4);
        if (n > data.length) bad();
        sst = Array.from({ length: n }, () => r.read(2));
      }
    });
    const dates = xfs.map((f) => (f >= 14 && f <= 22) || (f >= 45 && f <= 47) || isDateFormat(formats.get(f) ?? ''));

    const sheets = found.map(({ name, at }) => {
      const rows: XlsxCell[][] = [];
      let pending: [number, number] | null = null;
      const set = (r: number, c: number, v: XlsxCell) => {
        if (c >= MAX_COLUMNS || r > MAX_IMPORT_ROWS + 40) return;
        while (rows.length <= r) rows.push([]);
        const row = rows[r]!;
        while (row.length < c) row.push(null);
        row[c] = v;
      };
      const num = (r: number, c: number, xf: number, v: number) => set(r, c, dates[xf] && v >= 1 && v < 2_900_000 ? new Date(base + Math.floor(v) * 86_400_000) : v);
      scan(at, (type, p, len, segs) => {
        const u = (o: number) => dv.getUint16(p + o, true);
        if (type === 0x00fd) set(u(0), u(2), sst[dv.getUint32(p + 6, true)] ?? '');
        else if (type === 0x0204) set(u(0), u(2), new Strings([data.subarray(p + 6, p + len)]).read(2));
        else if (type === 0x0203) num(u(0), u(2), u(4), dv.getFloat64(p + 6, true));
        else if (type === 0x027e) num(u(0), u(2), u(4), rk(dv.getUint32(p + 6, true)));
        else if (type === 0x00bd) for (let i = 0; 4 + i * 6 + 6 <= len - 2; i++) num(u(0), u(2) + i, u(4 + i * 6), rk(dv.getUint32(p + 6 + i * 6, true)));
        else if (type === 0x0205) set(u(0), u(2), data[p + 7] ? null : data[p + 6] === 1);
        else if (type === 0x0006) {
          if (u(12) !== 0xffff) num(u(0), u(2), u(4), dv.getFloat64(p + 6, true));
          else if (data[p + 6] === 0) pending = [u(0), u(2)];
        } else if (type === 0x0207 && pending) {
          set(pending[0], pending[1], new Strings(segs()).read(2));
          pending = null;
        }
      });
      return { name, rows };
    });
    return sheets.length ? sheets : bad();
  } catch (e) {
    if (e instanceof XlsxError) throw e;
    throw new XlsxError('invalid');
  }
}
