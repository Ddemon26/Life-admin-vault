import Link from "next/link";
import type { KeyDateField } from "@/lib/reminders";
import { messages } from "@/messages/en";
import { saveDocumentReminders, saveRenewal } from "@/server/documents/actions";
import {
  changeCalendarFeed,
  savePreferences,
} from "@/server/reminders/actions";
import { ActionForm } from "./action-form";
import { Card, CardContent } from "./ui/card";

const text = messages.reminders;
type Ids = { householdId: string; documentId: string };

export function DocumentReminderForm({
  ids,
  enabled,
  offsets,
}: {
  ids: Ids;
  enabled: boolean;
  offsets: number[];
}) {
  return (
    <ActionForm action={saveDocumentReminders} label={text.save} secondary>
      <input type="hidden" name="householdId" value={ids.householdId} />
      <input type="hidden" name="documentId" value={ids.documentId} />
      <label className="flex items-center gap-2.5 text-sm font-medium">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabled}
          className="size-4 accent-primary"
        />
        {text.enabled}
      </label>
      <label className="form-field">
        {text.offsets}
        <input
          name="offsets"
          type="text"
          defaultValue={offsets.join(", ")}
          maxLength={80}
          required
        />
        <span className="font-normal text-muted-foreground">
          {text.offsetHint}
        </span>
      </label>
    </ActionForm>
  );
}

export function RenewalForm({
  ids,
  field,
  date,
  cancel,
}: {
  ids: Ids;
  field: KeyDateField;
  date: string | null;
  cancel: string;
}) {
  return (
    <ActionForm action={saveRenewal} label={text.renewSubmit}>
      <input type="hidden" name="householdId" value={ids.householdId} />
      <input type="hidden" name="documentId" value={ids.documentId} />
      <input type="hidden" name="dateField" value={field} />
      <label className="form-field">
        {text.dateFields[field]}
        <input type="date" name="date" defaultValue={date ?? ""} required />
      </label>
      <Link href={cancel} className="text-link inline-block text-sm">
        {text.cancel}
      </Link>
    </ActionForm>
  );
}

export function ReminderPreferencePanel({
  householdId,
  preferences,
}: {
  householdId: string;
  preferences: { emailEnabled: boolean; digestHour: number; timezone: string };
}) {
  return (
    <section
      className="mt-7 space-y-3"
      aria-labelledby="email-reminders-heading"
    >
      <h2 id="email-reminders-heading" className="text-xl font-semibold">
        {text.preferences}
      </h2>
      <p className="text-muted-foreground">{text.preferenceDescription}</p>
      <Card>
        <CardContent>
          <ActionForm action={savePreferences} label={text.savePreferences}>
            <input type="hidden" name="householdId" value={householdId} />
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                name="emailEnabled"
                defaultChecked={preferences.emailEnabled}
                className="size-4 accent-primary"
              />
              {text.emailEnabled}
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="form-field">
                {text.digestHour}
                <select
                  name="digestHour"
                  defaultValue={String(preferences.digestHour)}
                >
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option
                      key={hour}
                      value={hour}
                    >{`${String(hour).padStart(2, "0")}:00`}</option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                {text.timezone}
                <input
                  type="text"
                  name="timezone"
                  defaultValue={preferences.timezone}
                  maxLength={75}
                  required
                />
                <span className="font-normal text-muted-foreground">
                  {text.timezoneHint}
                </span>
              </label>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </section>
  );
}

export function CalendarPanel({
  householdId,
  url,
  canGenerate,
}: {
  householdId: string;
  url: string | null;
  canGenerate: boolean;
}) {
  if (!canGenerate && !url) return null;
  return (
    <section className="mt-7 space-y-3" aria-labelledby="calendar-heading">
      <h2 id="calendar-heading" className="text-xl font-semibold">
        {text.calendarTitle}
      </h2>
      <p className="text-muted-foreground">{text.calendarDescription}</p>
      <Card>
        <CardContent className="space-y-4">
          {url && (
            <label className="form-field">
              {text.calendarLink}
              <input value={url} readOnly />
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            {canGenerate && (
              <ActionForm
                action={changeCalendarFeed}
                label={url ? text.rotateCalendar : text.generateCalendar}
              >
                <input type="hidden" name="householdId" value={householdId} />
                <input type="hidden" name="action" value="generate" />
              </ActionForm>
            )}
            {url && (
              <ActionForm
                action={changeCalendarFeed}
                label={text.revokeCalendar}
                secondary
              >
                <input type="hidden" name="householdId" value={householdId} />
                <input type="hidden" name="action" value="revoke" />
              </ActionForm>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
