/**
 * @module StreamDownload — true streaming file download via StreamSaver.js.
 *
 * Self-host rationale: StreamSaver.js defaults to jimmywarting.github.io for
 * its MITM page and service worker. This app is deployed to GitHub Pages with
 * no external runtime dependencies, so mitm.html and sw.js are copied into
 * public/streamsaver/ at build time and configured here before the first call
 * to createWriteStream. The relative path resolves correctly under any Vite
 * `base` setting, including the GitHub Pages `/leadography/` subpath.
 */

import streamSaver from 'streamsaver';

streamSaver.mitm = './streamsaver/mitm.html';

/**
 * Namespace for streaming file download. One public symbol per module.
 *
 * Uses `ReadableStream.pipeTo` when present. Falls back to a manual
 * reader→writer loop when the method is absent (older browsers). Does not
 * materialise the full file in memory at any point; throws with a clear
 * message if streaming proves structurally impossible rather than silently
 * accumulating bytes in a Blob.
 */
export namespace StreamDownload {
  export async function save(input: {
    'filename': string;
    'stream': ReadableStream<Uint8Array>;
  }): Promise<void> {
    const writable = streamSaver.createWriteStream(input.filename);

    // Cast to an optional-pipeTo shape so TypeScript does not mark the else
    // branch as unreachable. DOM types guarantee pipeTo on ReadableStream;
    // the cast reflects the actual runtime landscape (older browsers may lack it).
    const maybeStream = input.stream as unknown as {
      'getReader': () => ReadableStreamDefaultReader<Uint8Array>;
      'pipeTo'?: (dest: WritableStream<Uint8Array>) => Promise<void>;
    };

    if (maybeStream.pipeTo !== undefined) {
      await maybeStream.pipeTo(writable);
      return;
    }

    // Manual reader→writer loop for environments without ReadableStream.pipeTo.
    // Throws on failure — no Blob fallback, no silent memory accumulation.
    const reader = maybeStream.getReader();
    const writer = writable.getWriter();
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) { break; }
        await writer.write(result.value);
      }
      await writer.close();
    } catch (err) {
      const cause = err instanceof Error ? err : new Error(String(err));
      await writer.abort(cause.message);
      throw cause;
    } finally {
      reader.releaseLock();
    }
  }
}
