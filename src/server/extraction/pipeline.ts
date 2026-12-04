import type { Suggestion } from "../../lib/extraction";
import type { RuntimeConfig } from "../config";
import { suggestWithAi } from "./ai";
import { recognizeText } from "./ocr";
import { readPdfText } from "./pdf";
import { renderPdfPage } from "./process-image";
import { suggestWithRules, type Profile, type TextLayer } from "./rules";

export async function readFileLayers(
  bytes: Buffer,
  mimeType: string,
  deadline: number,
) {
  const layers: TextLayer[] = [];
  let pageCount: number | null = mimeType === "application/pdf" ? null : 1;

  if (mimeType !== "application/pdf") {
    if (Date.now() < deadline) {
      const text = await recognizeText(bytes, mimeType).catch(() => "");
      if (text) layers.push({ text, source: "ocr" });
    }
    return { layers, pageCount };
  }

  const pdf = await readPdfText(bytes).catch(() => null);
  const pages = pdf?.pages ?? [""];
  pageCount = pdf?.pageCount ?? null;
  for (const [index, text] of pages.entries()) {
    if (text.match(/[\p{L}\p{N}]/gu)?.length && text.trim().length >= 12) {
      layers.push({ text, source: "text" });
    } else if (Date.now() < deadline) {
      const recognized = await renderPdfPage(bytes, index + 1, 1800)
        .then((image) => recognizeText(image, "image/png"))
        .catch(() => "");
      if (recognized) layers.push({ text: recognized, source: "ocr" });
      else if (text.trim()) layers.push({ text, source: "text" });
    } else if (text.trim()) {
      layers.push({ text, source: "text" });
    }
  }
  return { layers, pageCount };
}

export async function getSuggestions(
  config: Pick<RuntimeConfig, "AI_BASE_URL" | "AI_MODEL" | "AI_API_KEY">,
  layers: TextLayer[],
  profiles: Profile[],
) {
  const rules = suggestWithRules(layers, profiles);
  const ai = await suggestWithAi(
    config,
    layers.map(({ text }) => text).join("\n\n"),
    profiles,
  );
  const results = new Map<Suggestion["field"], Suggestion>();
  for (const item of [...rules, ...ai]) {
    const earlier = results.get(item.field);
    if (
      !earlier ||
      (item.confidence > earlier.confidence && earlier.source === "ai")
    )
      results.set(item.field, item);
  }
  return [...results.values()];
}
