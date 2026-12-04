export const extractionFields = [
  "title",
  "category",
  "personId",
  "issuer",
  "issueDate",
  "expiryDate",
  "renewalDate",
] as const;
export const extractionSources = ["text", "ocr", "rules", "ai"] as const;

export type ExtractionField = (typeof extractionFields)[number];
export type ExtractionSource = (typeof extractionSources)[number];
export type Suggestion = {
  field: ExtractionField;
  value: string;
  confidence: number;
  source: ExtractionSource;
};
