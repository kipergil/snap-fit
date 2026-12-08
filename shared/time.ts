/** Calendar helpers for daily limits, which reset at local midnight in the user's country. */

/** "YYYY-MM-DD" for `date` in `timeZone`. */
export function localDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Offset of `timeZone` from UTC at instant `ms`, in milliseconds (e.g. +3h for Istanbul). */
function offsetMs(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The UTC instant of 00:00 on `day` ("YYYY-MM-DD") in `timeZone`. */
export function zonedMidnight(day: string, timeZone: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let result = guess - offsetMs(guess, timeZone);
  // Second pass corrects the rare case where the offset changes between the guess and the answer (DST days).
  result = guess - offsetMs(result, timeZone);
  return new Date(result);
}

/** The next local midnight after `date` in `timeZone`. */
export function nextLocalMidnight(date: Date, timeZone: string): Date {
  const today = localDay(date, timeZone);
  const [y, m, d] = today.split("-").map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return zonedMidnight(tomorrow, timeZone);
}
