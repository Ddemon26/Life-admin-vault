import { z } from "zod";
import { allowedMimeTypes } from "@/lib/documents";
import { getSession } from "@/server/auth/auth";
import { requestIp } from "@/server/auth/rate-limit";
import { readDocumentFile } from "@/server/documents/queries";
import { renderHeic, renderPdfPage } from "@/server/extraction/process-image";

const ids = z.object({
  householdId: z.uuid(),
  documentId: z.uuid(),
  fileId: z.uuid(),
});
const extensions = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/webp": "webp",
};

export async function GET(
  request: Request,
  context: RouteContext<"/api/households/[householdId]/documents/[documentId]/files/[fileId]">,
) {
  const parsed = ids.safeParse(await context.params);
  const session = await getSession();
  const cacheHeaders = { "Cache-Control": "private, no-store" };
  if (!parsed.success || !session?.user.emailVerified)
    return new Response(null, { status: 404, headers: cacheHeaders });
  const { householdId, documentId, fileId } = parsed.data;
  const preview = new URL(request.url).searchParams.get("preview") === "1";
  const file = await readDocumentFile(
    { householdId, userId: session.user.id },
    documentId,
    fileId,
    !preview,
    requestIp(request.headers),
  );
  const type = z.enum(allowedMimeTypes).safeParse(file?.mimeType);
  if (!file || !type.success)
    return new Response(null, { status: 404, headers: cacheHeaders });

  let bytes = file.bytes;
  let mime = type.data;
  try {
    if (preview && mime === "application/pdf") {
      bytes = await renderPdfPage(bytes, 1, 900);
      mime = "image/png";
    }
    if (preview && mime === "image/heic") {
      bytes = await renderHeic(bytes);
      mime = "image/jpeg";
    }
  } catch {
    return new Response(null, { status: 422, headers: cacheHeaders });
  }

  const name = `life-vault-${fileId}.${extensions[mime]}`;
  return new Response(new Uint8Array(bytes), {
    headers: {
      ...cacheHeaders,
      "Content-Type": mime,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
