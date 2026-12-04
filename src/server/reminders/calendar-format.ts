export type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  updatedAt: Date;
};

function escapeText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\n|\r/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;")
    .replace(/[\x00-\x08\x0a-\x1f\x7f]/g, "");
}

function foldLine(value: string) {
  const lines = [""];
  let total = 0;
  for (const character of value) {
    const bytes = Buffer.byteLength(character);
    if (total + bytes > 75) {
      lines.push(" ");
      total = 1;
    }
    lines[lines.length - 1] += character;
    total += bytes;
  }
  return lines.join("\r\n");
}

export function formatCalendar(name: string, events: CalendarEvent[]) {
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Life Vault//Expiry Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  for (const event of events) {
    content.push(
      "BEGIN:VEVENT",
      `UID:${event.id}@life-vault`,
      `DTSTAMP:${event.updatedAt
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z")}`,
      `DTSTART;VALUE=DATE:${event.date.replaceAll("-", "")}`,
      `SUMMARY:${escapeText(event.title)}`,
      "END:VEVENT",
    );
  }
  return [...content, "END:VCALENDAR", ""].map(foldLine).join("\r\n");
}
