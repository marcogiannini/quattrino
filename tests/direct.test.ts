import { describe, expect, it } from 'vitest';
import { PassphraseCipher, utf8 } from '../src/core/crypto';
import { EncryptedFileError, plainCodec } from '../src/core/sync/plainCodec';

describe('dati sul server senza passphrase', () => {
  it('comprime e rilegge', async () => {
    const text = JSON.stringify({ x: 'spesa '.repeat(500) });
    const blob = await plainCodec.encrypt(utf8.enc(text));
    expect(blob.length).toBeLessThan(text.length / 5);
    expect(utf8.dec(await plainCodec.decrypt(blob))).toBe(text);
  });
  it('riconosce i file cifrati delle versioni precedenti', async () => {
    const old = await new PassphraseCipher('frase di prova', 1000).encrypt(utf8.enc('{}'));
    await expect(plainCodec.decrypt(old)).rejects.toBeInstanceOf(EncryptedFileError);
  });
});
