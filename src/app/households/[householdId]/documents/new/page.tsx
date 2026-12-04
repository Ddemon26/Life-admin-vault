import Link from "next/link";
import { notFound } from "next/navigation";
import { AiNotice } from "@/components/ai-notice";
import { DocumentUpload } from "@/components/document-upload";
import { Card, CardContent } from "@/components/ui/card";
import { messages } from "@/messages/en";
import { requireHousehold } from "@/server/households/page-access";

export default async function NewDocument({
  params,
}: PageProps<"/households/[householdId]/documents/new">) {
  const { householdId } = await params;
  const { household, writable } = await requireHousehold(householdId);
  if (!writable || household.role === "viewer") notFound();
  const text = messages.documents;
  const base = `/households/${householdId}/documents`;
  return (
    <>
      <Link className="text-link text-sm" href={base}>
        {text.browse}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        {text.uploadTitle}
      </h1>
      <p className="mt-3 text-muted-foreground">{text.uploadDescription}</p>
      <AiNotice />
      <Card className="mt-6 max-w-lg">
        <CardContent>
          <DocumentUpload householdId={householdId} />
        </CardContent>
      </Card>
    </>
  );
}
