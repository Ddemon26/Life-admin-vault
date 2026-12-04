import { messages } from "@/messages/en";
import { getCalendar } from "@/server/reminders/calendar";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/calendar/[token]">,
) {
  const { token } = await params;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
  if (!/^[\w-]{43}$/.test(token))
    return new Response(null, { status: 404, headers });
  const content = await getCalendar(
    token,
    new Date().toISOString().slice(0, 10),
    messages.reminders.expiryTitle,
  );
  if (content === null) return new Response(null, { status: 404, headers });
  return new Response(content, {
    headers: {
      ...headers,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="life-vault.ics"',
    },
  });
}
