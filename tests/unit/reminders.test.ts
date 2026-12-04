import ICAL from "ical.js";
import { expect, it } from "vitest";
import {
  digestDate,
  dueDate,
  reminderReturnPath,
  timeZone,
} from "@/lib/reminders";
import { formatCalendar } from "@/server/reminders/calendar-format";

it("uses calendar dates and honors local time across DST and the international date line", () => {
  expect(dueDate("2032-03-01", 1)).toBe("2032-02-29");
  expect(
    digestDate(new Date("2030-01-10T16:00:00Z"), "America/Los_Angeles", 9),
  ).toBeNull();
  expect(
    digestDate(new Date("2030-01-10T17:00:00Z"), "America/Los_Angeles", 9),
  ).toBe("2030-01-10");
  expect(
    digestDate(new Date("2030-01-09T19:00:00Z"), "Pacific/Kiritimati", 9),
  ).toBe("2030-01-10");
  expect(
    digestDate(new Date("2030-03-10T10:00:00Z"), "America/Los_Angeles", 2),
  ).toBe("2030-03-10");
  expect(timeZone.safeParse("Imaginary/Zone").success).toBe(false);
  expect(reminderReturnPath.safeParse("//example.test").success).toBe(false);
});

it("emits an RFC 5545 calendar with all-day dates and escaped UTF-8 text", () => {
  const title = `Le métro, école; ${"ñ".repeat(50)}\nNext line`;
  const content = formatCalendar("Test household", [
    {
      id: "test",
      title,
      date: "2032-02-29",
      updatedAt: new Date("2030-01-10T17:00:00Z"),
    },
  ]);
  const component = new ICAL.Component(ICAL.parse(content));
  const calendarEvent = new ICAL.Event(
    component.getFirstSubcomponent("vevent")!,
  );
  expect(calendarEvent.uid).toBe("test@life-vault");
  expect(calendarEvent.summary).toBe(title);
  expect(calendarEvent.startDate.toString()).toBe("2032-02-29");
  expect(calendarEvent.startDate.isDate).toBe(true);
  expect(
    content.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
  ).toBe(true);
});
