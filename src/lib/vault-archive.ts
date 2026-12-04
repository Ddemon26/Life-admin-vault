import { z } from "zod";
import {
  allowedMimeTypes,
  categories,
  documentStatuses,
  maxFileSize,
} from "./documents";
import { extractionFields, extractionSources } from "./extraction";
import { keyDateFields, reminderOffsets } from "./reminders";

const id = z.uuid();
const date = z.iso.date().nullable();
const timestamp = z.iso.datetime();
const timestamps = { createdAt: timestamp, updatedAt: timestamp };

export const archiveFilePath =
  /^documents\/[a-z0-9_-]{1,60}\/[a-z]+\/[a-f0-9-]{36}\/[0-9]+\.(?:pdf|jpg|png|heic|webp)$/;
export const mimeExtensions = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/webp": "webp",
} as const;

const archiveFile = z.strictObject({
  id,
  path: z.string().regex(archiveFilePath),
  mimeType: z.enum(allowedMimeTypes),
  sizeBytes: z.number().int().min(1).max(maxFileSize),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  position: z.number().int().min(0),
  pageCount: z.number().int().min(1).nullable(),
  textContent: z.string().max(200_000).nullable(),
  ...timestamps,
});

const archiveSuggestion = z.strictObject({
  field: z.enum(extractionFields),
  value: z.string().min(1).max(200),
  confidence: z.number().min(0).max(1),
  source: z.enum(extractionSources),
  confirmedAt: timestamp.nullable(),
  ...timestamps,
});

const archiveReminder = z.strictObject({
  dateField: z.enum(keyDateFields),
  offsetDays: z.number().int().min(0).max(3650),
  eventDate: z.iso.date(),
  dueAt: timestamp,
  sentAt: timestamp.nullable(),
  status: z.enum(["pending", "sent"]),
  ...timestamps,
  deliveries: z.array(
    z.strictObject({
      email: z.email(),
      localDay: z.iso.date(),
      claimedAt: timestamp,
      sentAt: timestamp.nullable(),
    }),
  ),
});

const archiveDocument = z.strictObject({
  id,
  personId: id.nullable(),
  title: z.string().min(1).max(200),
  category: z.enum(categories),
  issuer: z.string().max(200).nullable(),
  referenceLast4: z.string().max(4).nullable(),
  issueDate: date,
  expiryDate: date,
  renewalDate: date,
  notes: z.string().max(20_000),
  status: z.enum(documentStatuses),
  deletedAt: timestamp.nullable(),
  remindersEnabled: z.boolean(),
  reminderOffsets,
  ...timestamps,
  files: z.array(archiveFile),
  suggestions: z.array(archiveSuggestion),
  reminders: z.array(archiveReminder),
});

export const archiveManifest = z.strictObject({
  version: z.literal(1),
  household: z.strictObject({ name: z.string().trim().min(1).max(250) }),
  people: z.array(
    z.strictObject({
      id,
      displayName: z.string().min(1).max(100),
      memberEmail: z.email().nullable(),
      ...timestamps,
    }),
  ),
  documents: z.array(archiveDocument),
});

export type ArchiveManifest = z.infer<typeof archiveManifest>;
export type ArchiveFile = z.infer<typeof archiveFile>;
