import { z } from "zod";

const months =
  /Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?/i;
const names = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const fromYear = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/;
const fromDayOrMonth = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/;
const monthFirst = new RegExp(
  `\\b(${months.source})[. ]+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\\s+|[-/])(\\d{4})\\b`,
  "i",
);
const dayFirst = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?[ ./-]+(${months.source})[. ,/-]+(\\d{4})\\b`,
  "i",
);
const dateMatcher = new RegExp(
  [fromYear, fromDayOrMonth, monthFirst, dayFirst]
    .map(({ source }) => `(?:${source})`)
    .join("|"),
  "gi",
);

function iso(year: string, month: string | number, day: string | number) {
  const value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return z.iso.date().safeParse(value).data;
}

function monthNumber(name: string) {
  return names.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

export function datesIn(text: string) {
  const results: { value: string; confidence: number }[] = [];
  for (const [date] of text.matchAll(dateMatcher)) {
    const year = date.match(fromYear);
    const numbers = date.match(fromDayOrMonth);
    const month = date.match(monthFirst);
    const day = date.match(dayFirst);
    let value: string | undefined;
    let confidence = 0.94;
    if (year) value = iso(year[1], year[2], year[3]);
    else if (month) value = iso(month[3], monthNumber(month[1]), month[2]);
    else if (day) value = iso(day[3], monthNumber(day[2]), day[1]);
    else if (numbers) {
      const [, first, second, y] = numbers;
      value =
        Number(first) > 12 ? iso(y, second, first) : iso(y, first, second);
      if (Number(first) <= 12 && Number(second) <= 12 && first !== second)
        confidence = 0.72;
    }
    if (value) results.push({ value, confidence });
  }
  return results;
}
