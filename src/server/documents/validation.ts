import { fileTypeFromBuffer } from "file-type";
import {
  allowedMimeTypes,
  maxFileSize,
  type DocumentMime,
} from "../../lib/documents";

export class InvalidUpload extends Error {
  constructor(readonly reason: "fileSize" | "fileType" | "fileCount") {
    super(reason);
  }
}

export async function sniffDocumentType(
  bytes: Uint8Array,
): Promise<DocumentMime> {
  if (bytes.length === 0 || bytes.length > maxFileSize)
    throw new InvalidUpload("fileSize");
  let mime: string | undefined;
  try {
    mime = (await fileTypeFromBuffer(bytes))?.mime;
  } catch {
    throw new InvalidUpload("fileType");
  }
  // Both HEIF labels identify a supported HEIC-family container.
  if (
    mime === "image/heif" ||
    mime === "image/heif-sequence" ||
    mime === "image/heic-sequence"
  )
    return "image/heic";
  const supported = allowedMimeTypes.find((type) => type === mime);
  if (!supported) throw new InvalidUpload("fileType");
  return supported;
}
