import { categories, type DocumentFields } from "@/lib/documents";
import type { Suggestion } from "@/lib/extraction";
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
  review = false,
}: {
  ids: Ids;
  fields: DocumentFields;
  profiles: { id: string; name: string }[];
  review?: boolean;
}) {
  return (
    <ActionForm
      action={saveDocument}
      label={review ? text.confirmFields : text.edit}
    >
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

export function ReviewDocumentForm({
  ids,
  fields,
  profiles,
  suggestions,
}: {
  ids: Ids;
  fields: DocumentFields;
  profiles: { id: string; name: string }[];
  suggestions: Suggestion[];
}) {
  const values = { ...fields };
  const labels = {
    title: text.documentTitle,
    category: text.category,
    personId: text.person,
    issuer: text.issuer,
    issueDate: text.issueDate,
    expiryDate: text.expiryDate,
    renewalDate: text.renewalDate,
  };
  const shown: {
    field: Suggestion["field"];
    label: string;
    source: Suggestion["source"];
  }[] = [];

  for (const { field, value, source } of suggestions) {
    let label = value;
    if (field === "category") {
      const category = categories.find((option) => option === value);
      if (!category) continue;
      values.category = category;
      label = text.categories[category];
    } else if (field === "personId") {
      const profile = profiles.find(({ id }) => id === value);
      if (!profile) continue;
      values.personId = profile.id;
      label = profile.name;
    } else {
      values[field] = value;
    }
    shown.push({ field, label, source });
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {shown.length ? text.reviewDescription : text.noSuggestions}
      </p>
      {shown.length > 0 && (
        <dl className="divide-y rounded-lg bg-muted px-3 text-sm">
          {shown.map(({ field, label, source }) => (
            <div key={field} className="grid gap-1 py-2.5">
              <dt className="font-semibold">{labels[field]}</dt>
              <dd className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 break-words">{label}</span>
                <span className="text-muted-foreground">
                  {text.extractionSources[source]}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <EditDocumentForm ids={ids} fields={values} profiles={profiles} review />
    </div>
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
