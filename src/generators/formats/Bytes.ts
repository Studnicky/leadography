/**
 * Bytes — byte-encoding and gzip-compression utilities for generator output.
 * Uses TextEncoder (Node global) for UTF-8 encoding and CompressionStream
 * (Node 18+ global) for gzip. No Blob, no DOM, no node:* imports.
 *
 * @module
 */

export namespace Bytes {

  /**
   * Encodes a UTF-8 string to a Uint8Array using TextEncoder.
   */
  export const encode = (input: { readonly 'text': string }): Uint8Array => {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(input.text);
    return bytes;
  };

  /**
   * Gzip-compresses a UTF-8 string and returns the compressed bytes.
   * Uses the Web Streams CompressionStream API available in Node 18+.
   */
  export const gzip = async (input: { readonly 'text': string }): Promise<Uint8Array> => {
    const bytes = new TextEncoder().encode(input.text);
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    await writer.write(bytes);
    await writer.close();

    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    let reading = true;

    while (reading) {
      const result = await reader.read();
      if (result.done) {
        reading = false;
      } else {
        chunks.push(result.value);
      }
    }

    const totalLength = chunks.reduce((acc, chunk) => {
      return acc + chunk.length;
    }, 0);
    const out = new Uint8Array(totalLength);
    let offset = 0;
    const chunksLen = chunks.length;

    for (let i = 0; i < chunksLen; i += 1) {
      const chunk = chunks[i];
      if (chunk !== undefined) {
        out.set(chunk, offset);
        offset += chunk.length;
      }
    }

    return out;
  };

}
