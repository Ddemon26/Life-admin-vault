import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  DocumentStateForm,
  EditDocumentForm,
  ReadDocumentFields,
  ReviewDocumentForm,
} from "@/components/document-fields";
import { DocumentStatus } from "@/components/document-list";
import { DocumentPoll } from "@/components/document-poll";
import {
  DocumentReminderForm,
  RenewalForm,
} from "@/components/reminder-settings";
import { Card, CardContent } from "@/components/ui/card";
import { keyDateFields } from "@/lib/reminders";
import { messages } from "@/messages/en";
import { requestIp } from "@/server/auth/rate-limit";
import { getDocumentDetails } from "@/server/documents/queries";
import { requireHousehold } from "@/server/households/page-access";

export default async function DocumentPage({
  params,
  searchParams,
}: PageProps<"/households/[householdId]/documents/[documentId]">) {
  const { householdId, documentId } = await params;
  const { actor, household, writable } = await requireHousehold(householdId);
  if (!z.uuid().safeParse(documentId).success) notFound();
  const data = await getDocumentDetails(
    actor,
    documentId,
    requestIp(await headers()),
  );
  if (!data) notFound();

  const { document, pages, profiles, suggestions } = data;
  const text = messages.documents;
  const base = `/households/${householdId}/documents`;
  const ids = { householdId, documentId };
  const canWrite = writable && household.role !== "viewer";
  const needsReview = canWrite && document.status === "needs_review";
  const search = await searchParams;
  const review = needsReview && search.review === "1";
  const renew =
    canWrite && document.status === "active"
      ? z.enum(keyDateFields).safeParse(search.renew).data
      : undefined;

  return (
    <>
      <Link className="text-link text-sm" href={base}>
        {text.browse}
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight break-words sm:text-4xl">
          {document.title}
        </h1>
        <DocumentStatus status={document.status} />
      </div>
      {document.status === "processing" && <DocumentPoll />}
      {needsReview && !review && (
        <Link
          className="primary-button mt-4"
          href={`${base}/${documentId}?review=1`}
        >
          {text.reviewSuggestions}
        </Link>
      )}
      <div className="mt-7 grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section aria-labelledby="file-previews" className="min-w-0 space-y-3">
          <h2 id="file-previews" className="text-xl font-semibold">
            {text.preview}
          </h2>
          {pages.map((file) => {
            const path = `/api${base}/${documentId}/files/${file.id}`;
            const number = file.position + 1;
            return (
              <Card key={file.id}>
                <CardContent className="space-y-3 p-4 sm:p-5">
                  {/* The browser requests the preview directly with the user's session. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${path}?preview=1`}
                    alt={text.previewLabel(number)}
                    loading="lazy"
                    className="max-h-80 w-full rounded-md bg-muted object-contain"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <a className="text-link" href={path}>
                      {text.download(number)}
                    </a>
                    {file.pageCount && (
                      <span className="text-muted-foreground">
                        {text.pageCount(file.pageCount)}
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </section>
        <section
          aria-labelledby="document-details"
          className="min-w-0 space-y-3"
        >
          <h2 id="document-details" className="text-xl font-semibold">
            {renew
              ? messages.reminders.renewTitle
              : review
                ? text.reviewSuggestions
                : text.details}
          </h2>
          <Card>
            <CardContent>
              {renew ? (
                <RenewalForm
                  ids={ids}
                  field={renew}
                  date={document[renew]}
                  cancel={`${base}/${documentId}`}
                />
              ) : review ? (
                <ReviewDocumentForm
                  ids={ids}
                  fields={document}
                  profiles={profiles}
                  suggestions={suggestions}
                />
              ) : canWrite ? (
                <EditDocumentForm
                  ids={ids}
                  fields={document}
                  profiles={profiles}
                />
              ) : (
                <ReadDocumentFields
                  fields={document}
                  person={
                    profiles.find(({ id }) => id === document.personId)?.name
                  }
                />
              )}
            </CardContent>
          </Card>
          {canWrite && !renew && (
            <div className="space-y-3 pt-3">
              <details className="rounded-xl border bg-card p-4">
                <summary className="text-link cursor-pointer">
                  {messages.reminders.title}
                </summary>
                <p className="my-3 text-sm text-muted-foreground">
                  {messages.reminders.documentDescription}
                </p>
                <DocumentReminderForm
                  ids={ids}
                  enabled={document.remindersEnabled}
                  offsets={document.reminderOffsets}
                />
              </details>
              <DocumentStateForm
                ids={ids}
                action={document.status === "archived" ? "restore" : "archive"}
              />
              <details className="rounded-xl border bg-card p-4">
                <summary className="text-link cursor-pointer">
                  {text.delete}
                </summary>
                <p className="my-3 text-sm text-muted-foreground">
                  {text.deleteDescription}
                </p>
                <DocumentStateForm ids={ids} action="delete" />
              </details>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
