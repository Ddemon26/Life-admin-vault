import { randomBytes } from "node:crypto";
import { mkdtemp, open, rm, rmdir, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { RandomAccessReader } from "yauzl";
import {
  envelopeHeaderLength,
  openBytes,
  sealBytes,
} from "../storage/encryption";

const chunkSize = 2 * 1024 * 1024;
const storedChunkSize = chunkSize + envelopeHeaderLength;

export class ArchiveSpool extends RandomAccessReader {
  private readonly key = randomBytes(32);
  private readonly cache = new Map<number, Buffer>();
  private length = 0;

  private constructor(
    private readonly folder: string,
    private readonly file: FileHandle,
  ) {
    super();
  }

  static async open(body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
    const folder = await mkdtemp(join(tmpdir(), "life-vault-archive-"));
    let spool: ArchiveSpool | undefined;
    try {
      spool = new ArchiveSpool(
        folder,
        await open(join(folder, "archive"), "wx+", 0o600),
      );
      const reader = body.getReader();
      const buffer = Buffer.alloc(chunkSize);
      let buffered = 0;
      try {
        while (true) {
          signal?.throwIfAborted();
          const { value, done } = await reader.read();
          if (done) break;
          let offset = 0;
          while (offset < value.length) {
            const count = Math.min(chunkSize - buffered, value.length - offset);
            buffer.set(value.subarray(offset, offset + count), buffered);
            buffered += count;
            offset += count;
            if (buffered === chunkSize) {
              await spool.append(buffer);
              buffered = 0;
            }
          }
        }
        if (buffered) await spool.append(buffer.subarray(0, buffered));
      } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
      } finally {
        reader.releaseLock();
      }
      return spool;
    } catch (error) {
      if (spool) await spool.dispose();
      else await rmdir(folder);
      throw error;
    }
  }

  get size() {
    return this.length;
  }

  private async append(bytes: Uint8Array) {
    const index = Math.floor(this.length / chunkSize);
    await this.file.writeFile(
      sealBytes(bytes, this.key, `life-vault:transfer:${index}`),
    );
    this.length += bytes.length;
  }

  private async *readRange(start: number, end: number) {
    while (start < end) {
      const index = Math.floor(start / chunkSize);
      const chunkStart = index * chunkSize;
      const clearSize = Math.min(chunkSize, this.length - chunkStart);
      const plaintext = await this.readChunk(index, clearSize);
      yield plaintext.subarray(
        start - chunkStart,
        Math.min(clearSize, end - chunkStart),
      );
      start = chunkStart + clearSize;
    }
  }

  private async readChunk(index: number, clearSize: number) {
    const cached = this.cache.get(index);
    if (cached) return cached;
    const ciphertext = Buffer.alloc(clearSize + envelopeHeaderLength);
    let read = 0;
    while (read < ciphertext.length) {
      const { bytesRead } = await this.file.read(
        ciphertext,
        read,
        ciphertext.length - read,
        index * storedChunkSize + read,
      );
      if (!bytesRead) throw new Error("The transfer archive is incomplete.");
      read += bytesRead;
    }
    const plaintext = openBytes(
      ciphertext,
      this.key,
      `life-vault:transfer:${index}`,
    );
    if (this.cache.size >= 2)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(index, plaintext);
    return plaintext;
  }

  _readStreamForRange(start: number, end: number) {
    return Readable.from(this.readRange(start, end), { objectMode: false });
  }

  async dispose() {
    await this.file.close();
    this.key.fill(0);
    this.cache.clear();
    await rm(join(this.folder, "archive"), { force: true });
    await rmdir(this.folder);
  }
}
