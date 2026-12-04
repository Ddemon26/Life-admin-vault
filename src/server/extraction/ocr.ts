import { renderHeic, runImageProcess } from "./process-image";

export async function recognizeText(bytes: Uint8Array, mimeType: string) {
  const image = mimeType === "image/heic" ? await renderHeic(bytes) : bytes;
  try {
    const result = await runImageProcess(
      "tesseract",
      ["stdin", "stdout", "-l", "eng", "--psm", "3"],
      image,
      15_000,
    );
    return result.toString("utf8").trim();
  } catch {
    return "";
  }
}
