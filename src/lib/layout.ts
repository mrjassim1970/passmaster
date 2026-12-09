// Seat layouts: a hall's seat plan as structured data (zones → rows → seats), drawn live on screen.
// Stored on venue_halls.layout and copied onto screenings.layout when an event uses the hall.

export type LayoutRow = { row: string; seats: number; aisles?: number[] };
export type SeatedZone = { name: string; color: string; kind: "seated"; rows: LayoutRow[] };
export type StandingZone = { name: string; color: string; kind: "standing"; capacity: number };
export type Zone = SeatedZone | StandingZone;
export type Layout = { version: 1; zones: Zone[]; note?: string };

export const ZONE_COLORS = ["#7F77DD", "#1D9E75", "#D85A30", "#D4537E", "#378ADD", "#BA7517", "#639922", "#888780"];

export const LIMITS = { zones: 20, rowsPerZone: 100, seatsPerRow: 120, seatedTotal: 3000, standing: 10000 };

/** Seat label as stored in seats.label: "A12", or "L1-A12"; a dash is added when the row name ends in a digit ("Box3-2"). */
export const seatLabel = (row: string, n: number) => (/\d$/.test(row) ? `${row}-${n}` : `${row}${n}`);

export const zoneSeats = (z: Zone) => (z.kind === "seated" ? z.rows.reduce((a, r) => a + r.seats, 0) : 0);
export const seatedTotal = (l: Layout) => l.zones.reduce((a, z) => a + zoneSeats(z), 0);
export const standingTotal = (l: Layout) => l.zones.reduce((a, z) => a + (z.kind === "standing" ? z.capacity : 0), 0);
export const layoutTotal = (l: Layout) => seatedTotal(l) + standingTotal(l);

/** Every seat of a layout, in drawing order, ready to insert into the seats table. */
export function layoutSeats(l: Layout) {
  return l.zones.flatMap((z) =>
    z.kind === "seated" ? z.rows.flatMap((r) => Array.from({ length: r.seats }, (_, i) => ({ row: r.row, number: i + 1, label: seatLabel(r.row, i + 1), zone: z.name }))) : [],
  );
}

const cleanName = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/** Checks a layout from the database or a form; returns a clean copy, or an error message. */
export function parseLayout(raw: unknown): { layout: Layout } | { error: string } {
  const src = (typeof raw === "string" ? safeJson(raw) : raw) as { zones?: unknown; note?: unknown } | null;
  if (!src || !Array.isArray(src.zones)) return { error: "Layout has no zones." };
  if (src.zones.length > LIMITS.zones) return { error: `At most ${LIMITS.zones} zones.` };
  const zones: Zone[] = [];
  const names = new Set<string>();
  const rowNames = new Set<string>();
  for (const [i, z] of (src.zones as Record<string, unknown>[]).entries()) {
    const name = cleanName(z?.name, 40);
    if (!name) return { error: `Zone ${i + 1} needs a name.` };
    if (names.has(name.toLowerCase())) return { error: `Two zones are called "${name}".` };
    names.add(name.toLowerCase());
    const color = isColor(z.color) ? z.color : ZONE_COLORS[i % ZONE_COLORS.length];
    if (z.kind === "standing") {
      const capacity = Math.round(Number(z.capacity));
      if (!(capacity >= 1 && capacity <= LIMITS.standing)) return { error: `"${name}": capacity must be 1–${LIMITS.standing}.` };
      zones.push({ name, color, kind: "standing", capacity });
      continue;
    }
    const rows: LayoutRow[] = [];
    for (const r of Array.isArray(z.rows) ? (z.rows as Record<string, unknown>[]) : []) {
      const row = cleanName(r?.row, 12).toUpperCase().replace(/\s/g, "");
      const seats = Math.round(Number(r?.seats));
      if (!row || !/^[A-Z0-9-]+$/.test(row)) return { error: `"${name}": row names use letters, digits and dashes.` };
      if (rowNames.has(row)) return { error: `Row ${row} is used twice. Each row name must be unique in the hall.` };
      if (!(seats >= 1 && seats <= LIMITS.seatsPerRow)) return { error: `Row ${row}: 1–${LIMITS.seatsPerRow} seats.` };
      rowNames.add(row);
      const aisles = (Array.isArray(r.aisles) ? r.aisles : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n < seats);
      rows.push(aisles.length ? { row, seats, aisles: [...new Set(aisles)].sort((a, b) => a - b) } : { row, seats });
    }
    if (!rows.length) return { error: `"${name}" has no rows.` };
    if (rows.length > LIMITS.rowsPerZone) return { error: `"${name}": at most ${LIMITS.rowsPerZone} rows.` };
    zones.push({ name, color, kind: "seated", rows });
  }
  if (!zones.length) return { error: "Layout has no zones." };
  const layout: Layout = { version: 1, zones, ...(src.note ? { note: cleanName(src.note, 300) } : {}) };
  if (seatedTotal(layout) > LIMITS.seatedTotal) return { error: `At most ${LIMITS.seatedTotal} numbered seats per hall.` };
  return { layout };
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// ---------- the simple text form used by the layout editor ----------
// One line per row:  "A 24"   ·   "A-F 20" (rows A to F, 20 seats each)   ·   "A 24 | 8 16" (aisles after seats 8 and 16)

export function rowsToText(rows: LayoutRow[]): string {
  return rows.map((r) => `${r.row} ${r.seats}${r.aisles?.length ? ` | ${r.aisles.join(" ")}` : ""}`).join("\n");
}

export function textToRows(text: string): { rows: LayoutRow[] } | { error: string } {
  const rows: LayoutRow[] = [];
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const t = line.trim();
    if (!t) continue;
    // "A-F 20" is a range of single-letter rows; anything else ("L1-A 12", "BOX3 4") is one row name
    const m =
      /^([A-Za-z])\s*-\s*([A-Za-z])\s+(\d+)\s*(?:\|\s*([\d\s,]*))?$/.exec(t) ?? /^([A-Za-z0-9-]+)()\s+(\d+)\s*(?:\|\s*([\d\s,]*))?$/.exec(t);
    if (!m) return { error: `Line ${i + 1} ("${t}") should look like "A 24", "A-F 20" or "A 24 | 8 16".` };
    const [, from, to, n, aisleText] = m;
    const aisles = (aisleText ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
    const names = to ? letterRange(from, to) : [from];
    if (!names) return { error: `Line ${i + 1}: a row range goes from one letter to a later letter, like A-F.` };
    for (const row of names) rows.push({ row: row.toUpperCase(), seats: +n, ...(aisles.length ? { aisles } : {}) });
  }
  return { rows };
}

function letterRange(a: string, b: string): string[] | null {
  if (!/^[A-Za-z]$/.test(a)) return null;
  const [x, y] = [a.toUpperCase().charCodeAt(0), b.toUpperCase().charCodeAt(0)];
  if (y < x) return null;
  return Array.from({ length: y - x + 1 }, (_, i) => String.fromCharCode(x + i));
}

// ---------- helpers for building presets ----------

/** Theatre row letters, skipping I and O as most venues do: A, B, … H, J, … N, P, … */
export function rowLetters(count: number, skip = 0, prefix = ""): string[] {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ".split("");
  const out: string[] = [];
  // after Z come AA, BB, CC …
  for (let i = skip; out.length < count; i++) out.push(prefix + letters[i % letters.length].repeat(Math.floor(i / letters.length) + 1));
  return out;
}

/** Rows that widen by one seat towards the back and add up to exactly `total`; wide rows get two aisles. */
export function fanRows(names: string[], total: number): LayoutRow[] {
  const n = names.length;
  const base = Math.floor((total - (n * (n - 1)) / 2) / n);
  const extra = total - (n * base + (n * (n - 1)) / 2); // 0 … n-1 rows at the back get one more seat
  return names.map((row, i) => {
    const seats = base + i + (i >= n - extra ? 1 : 0);
    return seats >= 18 ? { row, seats, aisles: [Math.round(seats * 0.25), Math.round(seats * 0.75)] } : { row, seats };
  });
}
