import { SyncError, type RemoteFile, type RemoteStore } from './remote';

export interface ServerOptions {
  /** Vuota quando si accede con la sessione del sito (cookie). */
  accessKey: string;
  /** Vuoto = stesso sito (le Pages Functions rispondono su /api). */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/** Adattatore verso il server personale (vedi server/api.ts). I file arrivano già cifrati. */
export class ServerRemote implements RemoteStore {
  private readonly f: typeof fetch;
  private readonly base: string;

  constructor(private readonly opts: ServerOptions) {
    this.f = opts.fetchImpl ?? ((...a) => globalThis.fetch(...a));
    this.base = (opts.baseUrl ?? '').replace(/\/+$/, '');
  }

  private async call(path: string, init: RequestInit = {}, root = 'files'): Promise<Response> {
    let res: Response;
    try {
      res = await this.f(`${this.base}/api/${root}${path}`, {
        ...init,
        cache: 'no-store',
        // Il cookie di accesso al sito deve viaggiare con la richiesta.
        credentials: 'same-origin',
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          ...(this.opts.accessKey ? { Authorization: `Bearer ${this.opts.accessKey}` } : {}),
        },
      });
    } catch (e) {
      throw new SyncError('offline', 'Server non raggiungibile.', { cause: e });
    }
    if (res.ok) return res;
    if (res.status === 401) throw new SyncError('auth', this.opts.accessKey ? 'Chiave di accesso non valida.' : 'Accesso al sito scaduto: ricarica la pagina e accedi di nuovo.');
    if (res.status === 413) throw new SyncError('quota', 'Spazio sul server esaurito.');
    if (res.status === 503) throw new SyncError('remote', 'Server non configurato (ACCESS_KEY o database mancanti).');
    throw new SyncError('remote', `Errore del server (${res.status}).`);
  }

  async list(): Promise<RemoteFile[]> {
    const body = (await (await this.call('')).json()) as { files?: { name: string; version: number }[] };
    return (body.files ?? []).map((x) => ({ name: x.name, version: String(x.version) }));
  }
  async read(name: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.call(`/${encodeURIComponent(name)}`)).arrayBuffer());
  }
  async write(name: string, data: Uint8Array): Promise<void> {
    await this.call(`/${encodeURIComponent(name)}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: data as BodyInit });
  }
  async copies(): Promise<{ day: string; name: string }[]> {
    const body = (await (await this.call('', {}, 'history')).json()) as { copies?: { day: string; name: string }[] };
    return body.copies ?? [];
  }
  async readCopy(day: string, name: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.call(`/${encodeURIComponent(day)}/${encodeURIComponent(name)}`, {}, 'history')).arrayBuffer());
  }
  async remove(name: string): Promise<void> {
    await this.call(`/${encodeURIComponent(name)}`, { method: 'DELETE' });
  }
}
