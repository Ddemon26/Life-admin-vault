import { Suspense } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";
import { getHealth } from "@/server/health";

async function ServiceStatus() {
  const { checks } = await getHealth();
  const status = messages.status;

  return (
    <dl className="divide-y">
      {Object.entries(checks).map(([key, result]) => (
        <div
          key={key}
          className="flex items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
        >
          <dt className="font-medium">
            {key === "database" ? status.database : status.storage}
          </dt>
          <dd
            className={cn(
              "rounded-full px-3 py-1 text-sm font-semibold",
              result === "ok"
                ? "bg-success-surface text-success"
                : "bg-warning-surface text-warning",
            )}
          >
            {status[result]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function Home() {
  const status = messages.status;

  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        {status.title}
      </h1>
      <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
        {status.description}
      </p>
      <Card className="mt-8">
        <CardContent>
          <Suspense fallback={<p role="status">{status.loading}</p>}>
            <ServiceStatus />
          </Suspense>
        </CardContent>
      </Card>
      <form action="/status" method="get" className="mt-6">
        <button
          type="submit"
          className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-125"
        >
          {status.refresh}
        </button>
      </form>
    </>
  );
}
