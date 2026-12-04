import {
  and,
  asc,
  desc,
  eq,
  exists,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { DocumentFilters } from "../../lib/documents";
import { getDatabase, type Transaction } from "../db/client";
import {
  auditLog,
  documents,
  extractedFields,
  files,
  households,
  people,
} from "../db/schema";
import { HouseholdError, lockMembership } from "../households/access";
import { getStorage } from "../storage";
import { decryptFile } from "../storage/encryption";
import { documentWhere, filesWhere } from "./scope";

export type DocumentActor = { householdId: string; userId: string };

async function readHousehold<T>(
  actor: DocumentActor,
  read: (transaction: Transaction) => Promise<T>,
) {
  try {
    return await getDatabase().transaction(async (transaction) => {
      await lockMembership(transaction, actor.householdId, actor.userId, [
        "owner",
        "adult",
        "viewer",
      ]);
      return read(transaction);
    });
  } catch (error) {
    if (error instanceof HouseholdError && error.reason === "forbidden")
      return null;
    throw error;
  }
}

const summaryFields = {
  id: documents.id,
  title: documents.title,
  category: documents.category,
  status: documents.status,
  expiryDate: documents.expiryDate,
  createdAt: documents.createdAt,
};

export async function browseDocuments(
  actor: DocumentActor,
  filters: DocumentFilters,
  page: number,
) {
  const { householdId } = actor;
  return readHousehold(actor, async (transaction) => {
    const conditions: (SQL | undefined)[] = [
      eq(documents.householdId, householdId),
      isNull(documents.deletedAt),
    ];
    if (filters.person) conditions.push(eq(documents.personId, filters.person));
    if (filters.category)
      conditions.push(eq(documents.category, filters.category));
    if (filters.status) conditions.push(eq(documents.status, filters.status));
    if (filters.expiresIn !== undefined) {
      conditions.push(
        sql`${documents.expiryDate} between current_date and current_date + ${filters.expiresIn}::integer`,
      );
    }
    if (filters.search) {
      const query = sql`websearch_to_tsquery('simple', ${filters.search})`;
      const relatedFiles = transaction
        .select({ id: files.id })
        .from(files)
        .where(
          and(
            eq(files.householdId, householdId),
            eq(files.documentId, documents.id),
            sql`${files.searchVector} @@ ${query}`,
          ),
        );
      conditions.push(
        or(sql`${documents.searchVector} @@ ${query}`, exists(relatedFiles)),
      );
    }
    const orderBy = {
      newest: desc(documents.createdAt),
      oldest: asc(documents.createdAt),
      title: asc(documents.title),
      expiry: sql`${documents.expiryDate} asc nulls last`,
    }[filters.sort];
    const pageSize = 24;
    const results = await transaction
      .select({ ...summaryFields, personName: people.displayName })
      .from(documents)
      .leftJoin(
        people,
        and(
          eq(people.householdId, documents.householdId),
          eq(people.id, documents.personId),
        ),
      )
      .where(and(...conditions))
      .orderBy(orderBy, documents.id)
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    const profiles = await getProfiles(transaction, householdId);
    return {
      documents: results.slice(0, pageSize),
      hasMore: results.length > pageSize,
      profiles,
    };
  });
}

export async function getDashboardDocuments(actor: DocumentActor) {
  return readHousehold(actor, async (transaction) => {
    const scope = and(
      eq(documents.householdId, actor.householdId),
      isNull(documents.deletedAt),
    );
    const soon = await transaction
      .select(summaryFields)
      .from(documents)
      .where(
        and(
          scope,
          ne(documents.status, "archived"),
          sql`${documents.expiryDate} between current_date and current_date + 30`,
        ),
      )
      .orderBy(asc(documents.expiryDate), documents.id)
      .limit(5);
    const review = await transaction
      .select(summaryFields)
      .from(documents)
      .where(and(scope, eq(documents.status, "needs_review")))
      .orderBy(desc(documents.createdAt), documents.id)
      .limit(5);
    const recent = await transaction
      .select(summaryFields)
      .from(documents)
      .where(scope)
      .orderBy(desc(documents.createdAt), documents.id)
      .limit(5);
    return { soon, review, recent };
  });
}

function getProfiles(transaction: Transaction, householdId: string) {
  return transaction
    .select({ id: people.id, name: people.displayName })
    .from(people)
    .where(eq(people.householdId, householdId))
    .orderBy(people.displayName);
}

export async function getDocumentDetails(
  actor: DocumentActor,
  documentId: string,
  ip: string | null,
) {
  return readHousehold(actor, async (transaction) => {
    const [document] = await transaction
      .select({
        ...summaryFields,
        personId: documents.personId,
        issuer: documents.issuer,
        referenceLast4: documents.referenceLast4,
        issueDate: documents.issueDate,
        renewalDate: documents.renewalDate,
        notes: documents.notes,
        remindersEnabled: documents.remindersEnabled,
        reminderOffsets: documents.reminderOffsets,
      })
      .from(documents)
      .where(documentWhere(actor.householdId, documentId));
    if (!document) return null;
    const pages = await transaction
      .select({
        id: files.id,
        mimeType: files.mimeType,
        pageCount: files.pageCount,
        position: files.position,
      })
      .from(files)
      .where(filesWhere(actor.householdId, documentId))
      .orderBy(files.position);
    await transaction.insert(auditLog).values({
      ...actor,
      ip,
      action: "document.viewed",
      targetType: "document",
      targetId: documentId,
    });
    const suggestions =
      document.status === "needs_review"
        ? await transaction
            .select({
              field: extractedFields.field,
              source: extractedFields.source,
              value: extractedFields.value,
              confidence: extractedFields.confidence,
            })
            .from(extractedFields)
            .where(
              and(
                eq(extractedFields.householdId, actor.householdId),
                eq(extractedFields.documentId, documentId),
                isNull(extractedFields.confirmedAt),
              ),
            )
        : [];
    return {
      document,
      pages,
      suggestions,
      profiles: await getProfiles(transaction, actor.householdId),
    };
  });
}

export async function readDocumentFile(
  actor: DocumentActor,
  documentId: string,
  fileId: string,
  download: boolean,
  ip: string | null,
) {
  return readHousehold(actor, async (transaction) => {
    const [file] = await transaction
      .select({
        storageKey: files.storageKey,
        mimeType: files.mimeType,
        wrappedKey: households.wrappedDataKey,
      })
      .from(files)
      .innerJoin(
        documents,
        and(
          eq(files.documentId, documents.id),
          eq(files.householdId, documents.householdId),
        ),
      )
      .innerJoin(households, eq(households.id, documents.householdId))
      .where(
        and(
          documentWhere(actor.householdId, documentId),
          filesWhere(actor.householdId, documentId),
          eq(files.id, fileId),
        ),
      );
    if (!file) return null;
    const bytes = decryptFile(await getStorage().get(file.storageKey), {
      ...file,
      householdId: actor.householdId,
    });
    if (download)
      await transaction.insert(auditLog).values({
        ...actor,
        ip,
        action: "document.downloaded",
        targetType: "file",
        targetId: fileId,
      });
    return { bytes, mimeType: file.mimeType };
  });
}
