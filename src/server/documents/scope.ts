import { and, eq, isNull } from "drizzle-orm";
import { documents, files } from "../db/schema";

export function documentWhere(householdId: string, documentId: string) {
  return and(
    eq(documents.householdId, householdId),
    eq(documents.id, documentId),
    isNull(documents.deletedAt),
  );
}

export function filesWhere(householdId: string, documentId: string) {
  return and(
    eq(files.householdId, householdId),
    eq(files.documentId, documentId),
  );
}
