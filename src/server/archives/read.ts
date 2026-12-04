import { createHash } from "node:crypto";
import { archiveManifest, type ArchiveFile } from "../../lib/vault-archive";
import { fromRandomAccessReaderPromise, type Entry, type ZipFile } from "yauzl";
import { sniffDocumentType } from "../documents/validation";
import { ArchiveError } from "./errors";
import { ArchiveSpool } from "./spool";

const maxManifestBytes = 128 * 1024 * 1024;

async function entryBytes(zip: ZipFile, entry: Entry, limit: number) {
  if (entry.uncompressedSize > limit || (entry.generalPurposeBitFlag & 1) !== 0)
    throw new ArchiveError("invalidArchive");
  const stream = await zip.openReadStreamPromise(entry);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new ArchiveError("invalidArchive");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export async function openArchive(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
) {
  const spool = await ArchiveSpool.open(body, signal);
  let zip: ZipFile | undefined;
  try {
    zip = await fromRandomAccessReaderPromise(spool, spool.size, {
      autoClose: false,
      strictFileNames: true,
      validateEntrySizes: true,
    });
    const opened = zip;
    const entries = new Map<string, Entry>();
    for await (const entry of opened.eachEntry()) {
      if (entries.has(entry.fileName) || entries.size >= 500_000)
        throw new ArchiveError("invalidArchive");
      entries.set(entry.fileName, entry);
    }
    const manifestEntry = entries.get("vault.json");
    if (!manifestEntry) throw new ArchiveError("invalidArchive");
    const manifest = archiveManifest.parse(
      JSON.parse(
        (await entryBytes(opened, manifestEntry, maxManifestBytes)).toString(
          "utf8",
        ),
      ),
    );
    const personIds = new Set(manifest.people.map(({ id }) => id));
    const docIds = new Set(manifest.documents.map(({ id }) => id));
    if (
      personIds.size !== manifest.people.length ||
      docIds.size !== manifest.documents.length
    )
      throw new ArchiveError("invalidArchive");
    const expected = new Set<string>(["vault.json"]);
    for (const doc of manifest.documents) {
      if (doc.personId && !personIds.has(doc.personId))
        throw new ArchiveError("invalidArchive");
      if (
        doc.suggestions.some(
          ({ field, value }) => field === "personId" && !personIds.has(value),
        )
      )
        throw new ArchiveError("invalidArchive");
      for (const file of doc.files) {
        const entry = entries.get(file.path);
        if (
          !entry ||
          expected.has(file.path) ||
          entry.uncompressedSize !== file.sizeBytes
        )
          throw new ArchiveError("invalidArchive");
        expected.add(file.path);
      }
    }
    if (entries.size !== expected.size)
      throw new ArchiveError("invalidArchive");

    return {
      manifest,
      async read(file: ArchiveFile) {
        signal?.throwIfAborted();
        try {
          const bytes = await entryBytes(
            opened,
            entries.get(file.path)!,
            file.sizeBytes,
          );
          if (
            bytes.length !== file.sizeBytes ||
            createHash("sha256").update(bytes).digest("hex") !== file.sha256 ||
            (await sniffDocumentType(bytes)) !== file.mimeType
          )
            throw new ArchiveError("invalidArchive");
          return bytes;
        } catch {
          throw new ArchiveError("invalidArchive");
        }
      },
      async close() {
        opened.close();
        await spool.dispose();
      },
    };
  } catch {
    zip?.close();
    await spool.dispose();
    throw new ArchiveError("invalidArchive");
  }
}
