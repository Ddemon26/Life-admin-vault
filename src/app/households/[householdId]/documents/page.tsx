import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DocumentList } from "@/components/document-list";
import { Card, CardContent } from "@/components/ui/card";
import { categories, documentFilters, documentStatuses } from "@/lib/documents";
import { messages } from "@/messages/en";
import { browseDocuments } from "@/server/documents/queries";
import { requireHousehold } from "@/server/households/page-access";

export default async function DocumentsPage({
  params,
  searchParams,
}: PageProps<"/households/[householdId]/documents">) {
  const { householdId } = await params;
  const { actor, household, writable } = await requireHousehold(householdId);
  const search = await searchParams;
  const filters = documentFilters.parse(search);
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .catch(1)
    .parse(search.page);
  const results = await browseDocuments(actor, filters, page);
  if (!results) notFound();
  const text = messages.documents;
  const base = `/households/${householdId}/documents`;

  function pageLink(number: number) {
    const query = new URLSearchParams({ page: String(number) });
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    return `${base}?${query}`;
  }

  return (
    <>
      <Link className="text-link text-sm" href={`/households/${householdId}`}>
        {household.name}
      </Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {text.title}
        </h1>
        {writable && household.role !== "viewer" && (
          <Link href={`${base}/new`} className="primary-button">
            {text.upload}
          </Link>
        )}
      </div>
      <p className="mt-3 text-muted-foreground">{text.description}</p>
      <Card className="mt-6">
        <CardContent>
          <form method="get" action={base} className="space-y-4">
            <label className="form-field">
              {text.search}
              <input
                name="search"
                type="search"
                maxLength={160}
                defaultValue={filters.search}
                placeholder={text.searchPlaceholder}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="form-field">
                {text.category}
                <select name="category" defaultValue={filters.category ?? ""}>
                  <option value="">{text.any}</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {text.categories[category]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                {text.person}
                <select name="person" defaultValue={filters.person ?? ""}>
                  <option value="">{text.any}</option>
                  {results.profiles.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                {text.status}
                <select name="status" defaultValue={filters.status ?? ""}>
                  <option value="">{text.any}</option>
                  {documentStatuses.map((status) => (
                    <option key={status} value={status}>
                      {text.statuses[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                {text.expiresIn}
                <input
                  type="number"
                  name="expiresIn"
                  min={0}
                  max={3660}
                  defaultValue={filters.expiresIn}
                />
              </label>
              <label className="form-field">
                {text.sort}
                <select name="sort" defaultValue={filters.sort}>
                  {Object.entries(text.sortOptions).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="secondary-button">
              {text.apply}
            </button>
          </form>
        </CardContent>
      </Card>
      <Card className="mt-5">
        <CardContent>
          <DocumentList
            items={results.documents}
            empty={text.empty}
            base={base}
          />
        </CardContent>
      </Card>
      <div className="mt-4 flex flex-wrap justify-between gap-3">
        {page > 1 && (
          <Link href={pageLink(page - 1)} className="secondary-button">
            {text.previous}
          </Link>
        )}
        {results.hasMore && page < 10_000 && (
          <Link href={pageLink(page + 1)} className="secondary-button ml-auto">
            {text.next}
          </Link>
        )}
      </div>
    </>
  );
}
