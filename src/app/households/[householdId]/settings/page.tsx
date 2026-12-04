import Link from "next/link";
import { AiNotice } from "@/components/ai-notice";
import { ArchiveSettings } from "@/components/archive-settings";
import { BillingSettings } from "@/components/billing-settings";
import { ForwardingSettings } from "@/components/forwarding-settings";
import {
  CalendarPanel,
  ReminderPreferencePanel,
} from "@/components/reminder-settings";
import { Card, CardContent } from "@/components/ui/card";
import { messages } from "@/messages/en";
import { getRuntimeConfig } from "@/server/config";
import { requireHousehold } from "@/server/households/page-access";
import { getInboundToken } from "@/server/inbound/access";
import { getCalendarToken } from "@/server/reminders/calendar";
import { getReminderPreferences } from "@/server/reminders/schedule";

export default async function Settings({
  params,
  searchParams,
}: PageProps<"/households/[householdId]/settings">) {
  const { householdId } = await params;
  const { actor, household, writable } = await requireHousehold(householdId);
  const config = getRuntimeConfig();
  const forwardingToken =
    config.INBOUND_EMAIL_DOMAIN && writable && household.role !== "viewer"
      ? await getInboundToken(householdId, actor.userId)
      : null;
  const [token, preferences] = await Promise.all([
    getCalendarToken(householdId, actor.userId),
    getReminderPreferences(actor.userId),
  ]);
  const feed = token
    ? new URL(`/api/calendar/${token}`, config.APP_URL).href
    : null;
  const text = messages.settings;
  const integrations = [
    [text.email, true],
    [text.objectStorage, config.STORAGE_DRIVER === "s3"],
    [text.ai, Boolean(config.AI_BASE_URL)],
  ] as const;

  return (
    <>
      <Link className="text-link text-sm" href={`/households/${householdId}`}>
        {household.name}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        {messages.navigation.settings}
      </h1>
      <ReminderPreferencePanel
        householdId={householdId}
        preferences={preferences}
      />
      <CalendarPanel
        householdId={householdId}
        url={feed}
        canGenerate={writable}
      />
      {household.role === "owner" && (
        <ArchiveSettings householdId={householdId} canImport={writable} />
      )}
      {forwardingToken && (
        <ForwardingSettings
          householdId={householdId}
          address={`${forwardingToken}@${config.INBOUND_EMAIL_DOMAIN}`}
          canReplace={household.role === "owner" && writable}
        />
      )}
      <BillingSettings
        householdId={householdId}
        owner={household.role === "owner"}
        checkoutComplete={(await searchParams).checkout === "complete"}
      />
      <section
        className="mt-7 space-y-3"
        aria-labelledby="integrations-heading"
      >
        <h2 id="integrations-heading" className="text-xl font-semibold">
          {text.integrations}
        </h2>
        <p className="text-muted-foreground">{text.integrationDescription}</p>
        <Card>
          <CardContent>
            <dl className="divide-y">
              {integrations.map(([name, enabled]) => (
                <div
                  key={name}
                  className="flex justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <dt>{name}</dt>
                  <dd className="font-medium">
                    {enabled ? text.enabled : text.disabled}
                  </dd>
                </div>
              ))}
            </dl>
            <AiNotice />
          </CardContent>
        </Card>
      </section>
    </>
  );
}
