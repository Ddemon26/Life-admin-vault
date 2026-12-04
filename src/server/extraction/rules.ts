import type { Suggestion } from "../../lib/extraction";
import { datesIn } from "./dates";

export type TextLayer = { text: string; source: "text" | "ocr" };
export type Profile = { id: string; name: string };

const categoryRules = [
  [
    "identity",
    /\b(passport|driver'?s licen[cs]e|identity card|birth certificate)\b/i,
  ],
  ["insurance", /\b(insurance|insur(ed|er)|policy period)\b/i],
  ["vehicle", /\b(vehicle registration|roadworthiness|vehicle title)\b/i],
  ["home", /\b(residential lease|tenancy agreement|property deed|mortgage)\b/i],
  ["warranty", /\b(warranty|guarantee|extended protection)\b/i],
  ["receipt", /\b(receipt|invoice|point of sale)\b/i],
  ["medical", /\b(medical|prescription|clinic|patient)\b/i],
  ["tax", /\b(tax return|tax statement|notice of assessment)\b/i],
  ["finance", /\b(bank statement|investment|balance sheet)\b/i],
  ["legal", /\b(legal agreement|power of attorney|court)\b/i],
  ["education", /\b(transcript|diploma|enrolment|enrollment)\b/i],
] as const;

const dateLabels = {
  expiryDate:
    /\b(?:expires?(?:\s+(?:on|at))?|expir(?:y|ation)(?: date)?|date of expiry|valid (?:until|through)|return by|lease ends|end date)\b/i,
  renewalDate: /\b(?:renewal date|renews(?:\s+on)?|renew by|renewal due)\b/i,
  issueDate:
    /\b(?:date of issue|issue date|issued(?:\s+on)?|effective date|start date|purchased on)\b/i,
} as const;

export function normalizeName(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function suggestWithRules(
  layers: TextLayer[],
  profiles: Profile[],
): Suggestion[] {
  const text = layers.map((layer) => layer.text).join("\n");
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const suggestions: Suggestion[] = [];

  const first = layers[0];
  const title = first?.text
    .split(/\r?\n/)
    .find((line) => line.trim().length >= 4)
    ?.trim();
  if (
    title &&
    title.length <= 100 &&
    /\p{L}/u.test(title) &&
    !/\d{6}|[:=]/.test(title)
  ) {
    suggestions.push({
      field: "title",
      value: title,
      confidence: 0.65,
      source: first.source,
    });
  }
  const category = categoryRules.find(([, pattern]) =>
    pattern.test(lines.slice(0, 30).join("\n")),
  );
  if (category)
    suggestions.push({
      field: "category",
      value: category[0],
      confidence: 0.83,
      source: "rules",
    });
  const issuer = lines
    .map(
      (line) =>
        /^(?:issuer|issuing authority|issued by|insurer|provider|manufacturer|merchant|landlord)\s*[:–-]\s*(.{2,140})$/i.exec(
          line,
        )?.[1],
    )
    .find(Boolean);
  if (issuer)
    suggestions.push({
      field: "issuer",
      value: issuer,
      confidence: 0.84,
      source: "rules",
    });

  const names = ` ${normalizeName(text)} `;
  const matches = profiles.filter(({ name }) => {
    const normalized = normalizeName(name);
    return normalized.length >= 4 && names.includes(` ${normalized} `);
  });
  if (matches.length === 1)
    suggestions.push({
      field: "personId",
      value: matches[0].id,
      confidence: 0.84,
      source: "rules",
    });

  for (const [field, label] of Object.entries(dateLabels) as [
    keyof typeof dateLabels,
    RegExp,
  ][]) {
    for (const [index, line] of lines.entries()) {
      const match = label.exec(line);
      if (!match) continue;
      const remaining = line.slice(match.index + match[0].length).trim();
      const date =
        datesIn(remaining)[0] ??
        (remaining.length <= 2
          ? datesIn(lines[index + 1] ?? "")[0]
          : undefined);
      if (!date) continue;
      suggestions.push({ field, ...date, source: "rules" });
      break;
    }
  }

  const period =
    /\b(?:policy period|lease term|coverage period)\b([^\n]*(?:\n[^\n]*)?)/i.exec(
      text,
    )?.[1];
  if (period) {
    const [start, end] = datesIn(period);
    if (start && end && start.value <= end.value) {
      if (!suggestions.some(({ field }) => field === "issueDate"))
        suggestions.push({ ...start, field: "issueDate", source: "rules" });
      if (!suggestions.some(({ field }) => field === "expiryDate"))
        suggestions.push({ ...end, field: "expiryDate", source: "rules" });
    }
  }
  return suggestions;
}
