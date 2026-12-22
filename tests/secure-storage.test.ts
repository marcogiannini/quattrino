import { describe, expect, it } from 'vitest';
import { PassphraseCipher } from '../src/core/crypto';
import { Ledger } from '../src/core/ledger';
import { SecureStorage, isLockEnvelope } from '../src/storage/secureStorage';

class RawMem {
  v: unknown = null;
  async loadRaw() { return this.v === null ? null : structuredClone(this.v); }
  async saveRaw(x: unknown) { this.v = structuredClone(x); }
}
const fast = (p: string) => new PassphraseCipher(p, 1000);

describe('SecureStorage', () => {
  it('in chiaro finché il blocco non è attivo', async () => {
    const raw = new RawMem();
    const st = new SecureStorage(raw);
    const l = await Ledger.open(st, { locale: 'it-IT' });
    l.addTransaction({ type: 'expense', amountCents: 1234, date: '2026-01-02', categoryId: l.categories()[0].id, note: 'segreto' });
    await l.flush();
    expect(isLockEnvelope(raw.v)).toBe(false);
    expect(JSON.stringify(raw.v)).toContain('segreto');
  });

  it('con il blocco i dati salvati sono cifrati e si riaprono solo con la passphrase giusta', async () => {
    const raw = new RawMem();
    const st = new SecureStorage(raw);
    const l = await Ledger.open(st, { locale: 'it-IT' });
    l.addTransaction({ type: 'expense', amountCents: 999, date: '2026-01-02', categoryId: l.categories()[0].id, note: 'segreto' });
    await l.flush();
    await st.enable('una passphrase lunga', l.getState());
    expect(isLockEnvelope(raw.v)).toBe(true);
    const bytes = (raw.v as { data: Uint8Array }).data;
    expect(new TextDecoder().decode(bytes)).not.toContain('segreto');
    expect(await SecureStorage.isLocked(raw)).toBe(true);

    await expect(new SecureStorage(raw).load()).rejects.toThrow();
    await expect(new SecureStorage(raw, fast('sbagliata')).load()).rejects.toThrow();
    const ok = await Ledger.open(new SecureStorage(raw, new PassphraseCipher('una passphrase lunga')), { locale: 'it-IT' });
    expect(ok.transactions().some((x) => x.note === 'segreto')).toBe(true);
  });

  it('le modifiche successive restano cifrate e disable() riporta in chiaro', async () => {
    const raw = new RawMem();
    const st = new SecureStorage(raw);
    const l = await Ledger.open(st, { locale: 'it-IT' });
    await st.enable('una passphrase lunga', l.getState());
    l.addTransaction({ type: 'income', amountCents: 500, date: '2026-01-03', categoryId: l.categories().find((c) => c.kind === 'income')!.id, note: 'nuovo' });
    await l.flush();
    expect(isLockEnvelope(raw.v)).toBe(true);
    await st.disable(l.getState());
    expect(isLockEnvelope(raw.v)).toBe(false);
    expect(JSON.stringify(raw.v)).toContain('nuovo');
  });
});
