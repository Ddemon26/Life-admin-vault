import Link from "next/link";
import { notFound } from "next/navigation";
import { messages } from "@/messages/en";
import {
  getDashboardDocuments,
  type DocumentActor,
} from "@/server/documents/queries";
import { DocumentList } from "./document-list";
import { Card, CardContent } from "./ui/card";

export async function DocumentDashboard({
  actor,
  canWrite,
}: {
  actor: DocumentActor;
  canWrite: boolean;
}) {
  const data = await getDashboardDocuments(actor);
  if (!data) notFound();
  const text = messages.documents;
  const base = `/households/${actor.householdId}/documents`;

  return (
    <section
      className="mt-8 space-y-4"
      aria-labelledby="document-dashboard-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="document-dashboard-heading" className="text-xl font-semibold">
          {text.title}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Link className="secondary-button" href={base}>
            {text.browse}
          </Link>
          {canWrite && (
            <Link className="primary-button" href={`${base}/new`}>
              {text.upload}
            </Link>
          )}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {(["soon", "review", "recent"] as const).map((key) => (
          <Card key={key} className="min-w-0">
            <CardContent className="space-y-3 p-4 sm:p-5">
              <h3 className="font-semibold">{text[key]}</h3>
              <DocumentList
                items={data[key]}
                base={base}
                empty={text.emptyDashboard}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
