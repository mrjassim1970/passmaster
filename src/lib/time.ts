// Time helpers. Times are stored in UTC; forms use the event's time zone.

function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** "2026-12-23T19:00" in a time zone → ISO UTC string, or null. */
export function localInputToIso(value: string | null | undefined, timeZone: string): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const guess = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  const off = offsetMinutes(timeZone, guess);
  return new Date(guess.getTime() - off * 60000).toISOString();
}

/** ISO → "2026-12-23T19:00" in a time zone, for datetime-local inputs. */
export function isoToLocalInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const local = new Date(d.getTime() + offsetMinutes(timeZone, d) * 60000);
  return local.toISOString().slice(0, 16);
}

export function fmt(iso: string | null | undefined, timeZone: string, lang: "en" | "ar" = "en", withDate = true): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-KW" : "en-GB", {
    timeZone,
    ...(withDate ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
