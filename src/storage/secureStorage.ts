import { CryptoError, PassphraseCipher, utf8 } from '../core/crypto';
import type { LocalState, StorageAdapter } from '../core/types';
import type { IndexedDbStorage } from './indexedDb';

/**
 * Blocco opzionale dei dati locali: con la passphrase attiva, lo stato salvato nel browser/WebView è
 * cifrato (AES-256-GCM, chiave da PBKDF2) invece che in chiaro. La passphrase non viene mai salvata:
 * senza di essa i dati locali non sono recuperabili (resta il backup).
 */
export interface LockEnvelope {
  qtrLocked: 1;
  data: Uint8Array;
}

export const isLockEnvelope = (v: unknown): v is LockEnvelope =>
  typeof v === 'object' && v !== null && (v as LockEnvelope).qtrLocked === 1 && (v as LockEnvelope).data instanceof Uint8Array;

export class SecureStorage implements StorageAdapter {
  private cipher: PassphraseCipher | null;

  constructor(
    private readonly raw: Pick<IndexedDbStorage, 'loadRaw' | 'saveRaw'>,
    cipher: PassphraseCipher | null = null,
  ) {
    this.cipher = cipher;
  }

  /** True se i dati locali sul dispositivo sono cifrati. */
  static async isLocked(raw: Pick<IndexedDbStorage, 'loadRaw'>): Promise<boolean> {
    return isLockEnvelope(await raw.loadRaw());
  }

  get enabled(): boolean {
    return this.cipher !== null;
  }

  async load(): Promise<LocalState | null> {
    const v = await this.raw.loadRaw();
    if (v === null || v === undefined) return null;
    if (!isLockEnvelope(v)) return v as LocalState;
    if (!this.cipher) throw new CryptoError('auth-failed', 'I dati locali sono bloccati.');
    const plain = await this.cipher.decrypt(v.data);
    try {
      return JSON.parse(utf8.dec(plain)) as LocalState;
    } catch {
      throw new CryptoError('bad-format', 'Dati locali non leggibili.');
    }
  }

  async save(state: LocalState): Promise<void> {
    if (!this.cipher) return this.raw.saveRaw(state);
    const data = await this.cipher.encrypt(utf8.enc(JSON.stringify(state)));
    const env: LockEnvelope = { qtrLocked: 1, data };
    return this.raw.saveRaw(env);
  }

  /** Attiva (o cambia) la passphrase e riscrive subito lo stato cifrato. */
  async enable(passphrase: string, state: LocalState): Promise<void> {
    const prev = this.cipher;
    this.cipher = new PassphraseCipher(passphrase);
    try {
      await this.save(state);
    } catch (e) {
      this.cipher = prev;
      throw e;
    }
  }

  /** Toglie il blocco: lo stato torna in chiaro. */
  async disable(state: LocalState): Promise<void> {
    const prev = this.cipher;
    this.cipher = null;
    try {
      await this.save(state);
    } catch (e) {
      this.cipher = prev;
      throw e;
    }
  }
}
