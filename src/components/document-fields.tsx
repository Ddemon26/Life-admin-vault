import { categories, type DocumentFields } from "@/lib/documents";
import { messages } from "@/messages/en";
import { saveDocument, setDocumentState } from "@/server/documents/actions";
import { ActionForm } from "./action-form";

type Ids = { householdId: string; documentId: string };
const text = messages.documents;

function IdFields({ householdId, documentId }: Ids) {
  return (
    <>
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="documentId" value={documentId} />
    </>
  );
}

export function EditDocumentForm({
  ids,
  fields,
  profiles,
}: {
  ids: Ids;
  fields: DocumentFields;
  profiles: { id: string; name: string }[];
}) {
  return (
    <ActionForm action={saveDocument} label={text.edit}>
      <IdFields {...ids} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="form-field sm:col-span-2">
          {text.documentTitle}
          <input
            name="title"
            defaultValue={fields.title}
            maxLength={200}
            required
          />
        </label>
        <label className="form-field">
          {text.category}
          <select name="category" defaultValue={fields.category}>
            {categories.map((value) => (
              <option key={value} value={value}>
                {text.categories[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          {text.person}
          <select name="personId" defaultValue={fields.personId ?? ""}>
            <option value="">{text.noPerson}</option>
            {profiles.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          {text.issuer}
          <input
            name="issuer"
            defaultValue={fields.issuer ?? ""}
            maxLength={200}
          />
        </label>
        <label className="form-field">
          {text.referenceLast4}
          <input
            name="referenceLast4"
            defaultValue={fields.referenceLast4 ?? ""}
            maxLength={4}
          />
        </label>
        {(["issueDate", "expiryDate", "renewalDate"] as const).map((name) => (
          <label className="form-field" key={name}>
            {text[name]}
            <input type="date" name={name} defaultValue={fields[name] ?? ""} />
          </label>
        ))}
        <label className="form-field sm:col-span-2">
          {text.notes}
          <textarea
            name="notes"
            defaultValue={fields.notes}
            maxLength={20_000}
            rows={4}
            className="w-full rounded-lg border border-[#868fa3] bg-card p-3 text-base"
          />
        </label>
      </div>
    </ActionForm>
  );
}

export function ReadDocumentFields({
  fields,
  person,
}: {
  fields: DocumentFields;
  person?: string;
}) {
  const entries = {
    category: text.categories[fields.category],
    person,
    issuer: fields.issuer,
    referenceLast4: fields.referenceLast4,
    issueDate: fields.issueDate,
    expiryDate: fields.expiryDate,
    renewalDate: fields.renewalDate,
    notes: fields.notes,
  };
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {Object.entries(entries).map(
        ([key, value]) =>
          value && (
            <div key={key} className="min-w-0">
              <dt className="text-sm font-medium text-muted-foreground">
                {text[key as keyof typeof entries]}
              </dt>
              <dd className="break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

export function DocumentStateForm({
  ids,
  action,
}: {
  ids: Ids;
  action: "archive" | "restore" | "delete";
}) {
  return (
    <ActionForm action={setDocumentState} label={text[action]} secondary>
      <IdFields {...ids} />
      <input type="hidden" name="action" value={action} />
    </ActionForm>
  );
}
