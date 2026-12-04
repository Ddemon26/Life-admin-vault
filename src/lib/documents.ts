import { z } from "zod";

export const categories = [
  "identity",
  "insurance",
  "vehicle",
  "home",
  "warranty",
  "receipt",
  "medical",
  "tax",
  "finance",
  "legal",
  "education",
  "other",
] as const;
export const documentStatuses = [
  "processing",
  "needs_review",
  "active",
  "archived",
] as const;
export const allowedMimeTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/webp",
] as const;
export const maxFileSize = 25_000_000;
export const maxFilesPerUpload = 6;
export const uploadAccept = ".pdf,.jpeg,.jpg,.png,.heic,.heif,.webp";
export type DocumentMime = (typeof allowedMimeTypes)[number];

const sortOptions = ["newest", "oldest", "title", "expiry"] as const;
const expiresIn = z.coerce.number().int().min(0).max(3660);

export const documentFilters = z.object({
  search: z.string().trim().max(160).catch(""),
  person: z.uuid().optional().catch(undefined),
  category: z.enum(categories).optional().catch(undefined),
  status: z.enum(documentStatuses).optional().catch(undefined),
  expiresIn: z
    .preprocess(
      (value) => (value === "" ? undefined : value),
      expiresIn.optional(),
    )
    .catch(undefined),
  sort: z.enum(sortOptions).catch("newest"),
});

export type DocumentFilters = z.infer<typeof documentFilters>;

const blankDate = z.iso
  .date()
  .or(z.literal(""))
  .transform((date) => date || null);

export const documentFields = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(categories),
  personId: z
    .uuid()
    .or(z.literal(""))
    .transform((value) => value || null),
  issuer: z
    .string()
    .trim()
    .max(200)
    .transform((value) => value || null),
  referenceLast4: z
    .string()
    .trim()
    .max(4)
    .transform((value) => value || null),
  issueDate: blankDate,
  expiryDate: blankDate,
  renewalDate: blankDate,
  notes: z.string().trim().max(20_000),
});

export type DocumentFields = z.infer<typeof documentFields>;
