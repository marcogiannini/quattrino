import { isEncryptedBlob } from '../crypto';
import type { Codec } from './engine';

/** Il file sul server è cifrato con una passphrase (versioni precedenti): in modalità diretta si ignora. */
export class EncryptedFileError extends Error {}

/**
 * Modalità "dati sul server": i file non sono cifrati dall'app (li protegge l'accesso al sito), solo
 * compressi per restare sotto il limite di dimensione di D1.
 */
async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const body = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

export const plainCodec: Codec = {
  encrypt: (plain) => pipe(plain, new CompressionStream('gzip')),
  async decrypt(blob) {
    if (isEncryptedBlob(blob)) throw new EncryptedFileError('File cifrato.');
    return pipe(blob, new DecompressionStream('gzip'));
  },
};
