import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { categories, documentStatuses } from "../../lib/documents";
import { planNames, subscriptionStatuses } from "../../lib/billing";
import { extractionFields, extractionSources } from "../../lib/extraction";
import { keyDateFields } from "../../lib/reminders";

function timestamps() {
  return {
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  };
}

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  ...timestamps(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: text("token").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    ...timestamps(),
  },
  (table) => [
    unique().on(table.providerId, table.accountId),
    index("accounts_user_idx").on(table.userId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    requests: integer("requests").notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    ...timestamps(),
  },
  (table) => [index("auth_rate_limits_expiry_idx").on(table.closesAt)],
);

export const households = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  plan: text("plan").notNull().default("self_hosted"),
  wrappedDataKey: text("wrapped_data_key").notNull(),
  inboundToken: text("inbound_token")
    .notNull()
    .unique()
    .default(sql`replace(gen_random_uuid()::text, '-', '')`),
  primaryUserId: uuid("primary_user_id")
    .unique()
    .references(() => users.id, { onDelete: "set null" }),
  ...timestamps(),
});

export const householdRole = pgEnum("household_role", [
  "owner",
  "adult",
  "viewer",
]);
export const inviteRole = pgEnum("invite_role", ["adult", "viewer"]);

export const householdMembers = pgTable(
  "household_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: householdRole("role").notNull(),
    ...timestamps(),
  },
  (table) => [
    unique().on(table.householdId, table.userId),
    uniqueIndex("household_members_one_owner_idx")
      .on(table.householdId)
      .where(sql`${table.role} = 'owner'`),
    index("household_members_user_idx").on(table.userId),
  ],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: inviteRole("role").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [unique().on(table.householdId, table.email)],
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    userId: uuid("user_id"),
    ...timestamps(),
  },
  (table) => [
    index("people_household_idx").on(table.householdId),
    unique().on(table.householdId, table.userId),
    unique().on(table.householdId, table.id),
    foreignKey({
      columns: [table.householdId, table.userId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    ip: text("ip"),
    ...timestamps(),
  },
  (table) => [
    index("audit_log_household_created_idx").on(
      table.householdId,
      table.createdAt,
    ),
  ],
);

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
export const documentCategory = pgEnum("document_category", categories);
export const documentStatus = pgEnum("document_status", documentStatuses);
export const extractionField = pgEnum("extraction_field", extractionFields);
export const extractionSource = pgEnum("extraction_source", extractionSources);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    personId: uuid("person_id"),
    title: text("title").notNull(),
    category: documentCategory("category").notNull().default("other"),
    issuer: text("issuer"),
    referenceLast4: text("reference_last4"),
    issueDate: date("issue_date", { mode: "string" }),
    expiryDate: date("expiry_date", { mode: "string" }),
    renewalDate: date("renewal_date", { mode: "string" }),
    notes: text("notes").notNull().default(""),
    status: documentStatus("status").notNull().default("processing"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    remindersEnabled: boolean("reminders_enabled").notNull().default(true),
    reminderOffsets: integer("reminder_offsets")
      .array()
      .notNull()
      .default(sql`ARRAY[90, 30, 7]::integer[]`),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple', title || ' ' || notes)`,
    ),
    ...timestamps(),
  },
  (table) => [
    unique().on(table.householdId, table.id),
    foreignKey({
      columns: [table.householdId, table.personId],
      foreignColumns: [people.householdId, people.id],
    }),
    index("documents_household_created_idx")
      .on(table.householdId, table.createdAt)
      .where(sql`${table.deletedAt} is null`),
    index("documents_household_expiry_idx")
      .on(table.householdId, table.expiryDate)
      .where(sql`${table.deletedAt} is null`),
    index("documents_deleted_idx")
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`),
    index("documents_search_idx").using("gin", table.searchVector),
  ],
);

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    documentId: uuid("document_id").notNull(),
    storageKey: uuid("storage_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    position: integer("position").notNull(),
    pageCount: integer("page_count"),
    textContent: text("text_content"),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(text_content, ''))`,
    ),
    ...timestamps(),
  },
  (table) => [
    foreignKey({
      columns: [table.householdId, table.documentId],
      foreignColumns: [documents.householdId, documents.id],
    }).onDelete("cascade"),
    unique().on(table.householdId, table.documentId, table.position),
    index("files_search_idx").using("gin", table.searchVector),
  ],
);

export const extractedFields = pgTable(
  "extracted_fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    documentId: uuid("document_id").notNull(),
    field: extractionField("field").notNull(),
    value: text("value").notNull(),
    confidence: doublePrecision("confidence").notNull(),
    source: extractionSource("source").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    foreignKey({
      columns: [table.householdId, table.documentId],
      foreignColumns: [documents.householdId, documents.id],
    }).onDelete("cascade"),
    unique().on(table.householdId, table.documentId, table.field),
  ],
);

export const reminderField = pgEnum("reminder_field", keyDateFields);
export const reminderStatus = pgEnum("reminder_status", ["pending", "sent"]);

export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    documentId: uuid("document_id").notNull(),
    dateField: reminderField("date_field").notNull(),
    offsetDays: integer("offset_days").notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    status: reminderStatus("status").notNull().default("pending"),
    ...timestamps(),
  },
  (table) => [
    foreignKey({
      columns: [table.householdId, table.documentId],
      foreignColumns: [documents.householdId, documents.id],
    }).onDelete("cascade"),
    unique().on(
      table.householdId,
      table.documentId,
      table.dateField,
      table.offsetDays,
    ),
    unique().on(table.householdId, table.id),
    index("reminders_household_due_idx").on(table.householdId, table.dueAt),
  ],
);

export const notificationPrefs = pgTable("notification_prefs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  emailEnabled: boolean("email_enabled").notNull().default(true),
  digestHour: integer("digest_hour").notNull().default(9),
  timezone: text("timezone").notNull().default("UTC"),
  ...timestamps(),
});

export const reminderDigests = pgTable(
  "reminder_digests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDay: date("local_day", { mode: "string" }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [unique().on(table.userId, table.localDay)],
);

export const reminderDeliveries = pgTable(
  "reminder_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    reminderId: uuid("reminder_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    digestId: uuid("digest_id")
      .notNull()
      .references(() => reminderDigests.id, { onDelete: "cascade" }),
    ...timestamps(),
  },
  (table) => [
    foreignKey({
      columns: [table.householdId, table.reminderId],
      foreignColumns: [reminders.householdId, reminders.id],
    }).onDelete("cascade"),
    unique().on(table.householdId, table.reminderId, table.userId),
    index("reminder_deliveries_digest_idx").on(table.digestId),
  ],
);

export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    userId: uuid("user_id").notNull(),
    secretToken: text("secret_token").notNull().unique(),
    ...timestamps(),
  },
  (table) => [
    foreignKey({
      columns: [table.householdId, table.userId],
      foreignColumns: [householdMembers.householdId, householdMembers.userId],
    }).onDelete("cascade"),
    unique().on(table.householdId, table.userId),
  ],
);

export const inboundMessages = pgTable(
  "inbound_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    messageKey: text("message_key").notNull(),
    documentIds: uuid("document_ids").array().notNull(),
    queuedAt: timestamp("queued_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [unique().on(table.householdId, table.messageKey)],
);

export const billingPlan = pgEnum("billing_plan", planNames);
export const subscriptionStatus = pgEnum(
  "subscription_status",
  subscriptionStatuses,
);

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .unique()
    .references(() => households.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  stripeCheckoutId: text("stripe_checkout_id"),
  stripePendingPrice: text("stripe_pending_price"),
  plan: billingPlan("plan"),
  status: subscriptionStatus("status").notNull().default("none"),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  trialUsedAt: timestamp("trial_used_at", { withTimezone: true }),
  lastStripeEventAt: timestamp("last_stripe_event_at", { withTimezone: true }),
  ...timestamps(),
});

export const billingEvents = pgTable(
  "billing_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    eventId: text("event_id").notNull().unique(),
    ...timestamps(),
  },
  (table) => [index("billing_events_household_idx").on(table.householdId)],
);
