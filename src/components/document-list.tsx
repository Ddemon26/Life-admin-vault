import Link from "next/link";
import type { categories, documentStatuses } from "@/lib/documents";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type Summary = {
  id: string;
  title: string;
  category: (typeof categories)[number];
  status: (typeof documentStatuses)[number];
  expiryDate: string | null;
  personName?: string | null;
};

export function DocumentStatus({ status }: { status: Summary["status"] }) {
  return (
    <span
      className={cn(
        "max-w-full rounded-full px-2.5 py-1 text-sm font-semibold",
        {
          "bg-muted text-muted-foreground":
            status === "archived" || status === "processing",
          "bg-warning-surface text-warning": status === "needs_review",
          "bg-success-surface text-success": status === "active",
        },
      )}
    >
      {messages.documents.statuses[status]}
    </span>
  );
}

const formatDate = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function DocumentList({
  items,
  base,
  empty,
}: {
  items: Summary[];
  base: string;
  empty: string;
}) {
  const text = messages.documents;
  if (!items.length) return <p className="text-muted-foreground">{empty}</p>;

  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <Link
              className="text-link min-w-0 break-words"
              href={`${base}/${item.id}`}
              prefetch={false}
            >
              {item.title}
            </Link>
            <DocumentStatus status={item.status} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>{text.categories[item.category]}</span>
            {item.personName && (
              <span className="min-w-0 break-words">{item.personName}</span>
            )}
            {item.expiryDate && (
              <span>
                {text.expires(formatDate.format(new Date(item.expiryDate)))}
              </span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
