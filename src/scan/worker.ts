/** Legge una foto fuori dalla pagina, così l'app non si blocca. Vive per una sola lettura: chiudendolo si libera la memoria. */
import * as ort from 'onnxruntime-web/wasm';
import wasm from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import loader from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import { modelFiles } from './model';
import { Progress, readReceipt, type Img, type Net, type Timing } from './ocr';

ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href, mjs: new URL(loader, self.location.href).href };
// Più processi insieme richiederebbero l'isolamento del sito, che impedirebbe l'accesso con Google.
ort.env.wasm.numThreads = 1;

const net = (s: ort.InferenceSession): Net => async (data, dims) => {
  const input = new ort.Tensor('float32', data, dims);
  const out = (await s.run({ [s.inputNames[0]!]: input }))[s.outputNames[0]!]!;
  return { data: out.data as Float32Array, dims: out.dims };
};

/** Le lettere che il modello sa leggere, una per riga, stanno nel file stesso (metadati ONNX, voce "character"). */
function alphabet(file: ArrayBuffer): string[] {
  const b = new Uint8Array(file);
  // ModelProto.metadata_props è il campo 14 (0x72): { key = 1, value = 2 }. Si percorrono i soli campi di primo livello.
  let i = 0;
  const varint = (): number => {
    let v = 0;
    for (let k = 1; ; k *= 128) {
      const x = b[i++]!;
      v += (x & 127) * k;
      if (x < 128) return v;
    }
  };
  const text = (n: number): string => new TextDecoder().decode(b.subarray(i, i + n));
  while (i < b.length) {
    const tag = varint();
    const kind = tag & 7;
    if (kind === 0) varint();
    else if (kind === 2) {
      const n = varint();
      const end = i + n;
      if (tag >> 3 === 14) {
        let key = '';
        while (i < end) {
          const field = varint() >> 3;
          const len = varint();
          if (field === 1) key = text(len);
          else if (field === 2 && key === 'character') return text(len).split('\n');
          i += len;
        }
      }
      i = end;
    } else throw new Error('scan-model');
  }
  throw new Error('scan-model');
}

self.onmessage = async (e: MessageEvent<{ img: Img; today: string } | { keep: true }>) => {
  try {
    if ('keep' in e.data) {
      for (const url of [ort.env.wasm.wasmPaths].flatMap((p) => Object.values(p as Record<string, string>))) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`motore ${res.status}`);
        await res.arrayBuffer();
      }
      self.postMessage({});
      return;
    }
    const progress = new Progress((done) => self.postMessage({ done }));
    const loaded = progress.phase(0.1);
    const [det, rec] = await modelFiles();
    const chars = alphabet(rec);
    // Senza riserva di memoria: ciò che serve per una scritta si libera subito.
    const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false };
    const model = { det: net(await ort.InferenceSession.create(det, options)), rec: net(await ort.InferenceSession.create(rec, options)), chars };
    loaded(1);
    const time: Timing = { detect: 0, read: 0, boxes: 0, passes: 0 };
    self.postMessage({ receipt: await readReceipt(model, e.data.img, e.data.today, time, progress), time });
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
