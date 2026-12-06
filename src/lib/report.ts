import "server-only";
import { db } from "./supabase";
import type { EventRow } from "./server";
import type { Screening } from "./tickets";

// Everything the Reports tab, its Excel file and its print view show, computed in one place.

export type ReportTicket = {
  id: string; reference: string; serial: number | null; idx: number; plus_one_name: string | null; status: string;
  checked_in_at: string | null; checked_in_gate: string | null; screening_id: string; created_at: string;
  seats: { label: string } | null;
  guests: { name: string; phone: string | null; company: string | null; category: string; host_id: string | null; source: string } | null;
};
type Host = { id: string; name: string; quota: number; category: string };
type Gate = { id: string; name: string };

export type Line = { key: string; name: string; given: number; in: number; quota?: number; capacity?: number | null };

export type Report = {
  generatedAt: string;
  parties: number;
  issued: number;
  checkedIn: number;
  toArrive: number;
  cancelled: number;
  pct: number;
  halls: Line[];
  sponsors: Line[];
  categories: Line[];
  gates: Line[];
  arrivals: { at: string; label: string; n: number }[];
  peak: { label: string; n: number } | null;
  firstIn: string | null;
  lastIn: string | null;
  doorIssues: { result: string; n: number }[];
  tickets: ReportTicket[];
  hostName: (id: string | null | undefined) => string;
  gateName: (id: string | null | undefined) => string;
  hallName: (id: string | null | undefined) => string;
};

/** Read every row of a query, 1000 at a time (the API returns at most 1000 per request). */
export async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const SLOT_MIN = 15;

export async function loadReport(ev: EventRow): Promise<Report> {
  const [tickets, screenings, hosts, gates, scans, partiesRes] = await Promise.all([
    all<ReportTicket>((a, b) =>
      db()
        .from("tickets")
        .select("id, reference, serial, idx, plus_one_name, status, checked_in_at, checked_in_gate, screening_id, created_at, seats(label), guests(name, phone, company, category, host_id, source)")
        .eq("event_id", ev.id)
        .order("serial", { nullsFirst: false })
        .order("created_at")
        .range(a, b),
    ),
    all<Screening>((a, b) => db().from("screenings").select("*").eq("event_id", ev.id).order("sort").range(a, b)),
    all<Host>((a, b) => db().from("hosts").select("id, name, quota, category").eq("event_id", ev.id).order("name").range(a, b)),
    all<Gate>((a, b) => db().from("gates").select("id, name").eq("event_id", ev.id).order("created_at").range(a, b)),
    all<{ result: string }>((a, b) => db().from("scans").select("result").eq("event_id", ev.id).neq("result", "admitted").range(a, b)),
    db().from("guests").select("id", { count: "exact", head: true }).eq("event_id", ev.id).is("deleted_at", null),
  ]);

  const live = tickets.filter((t) => t.status !== "cancelled");
  const isIn = (t: ReportTicket) => t.status === "checked_in";
  const checkedIn = live.filter(isIn).length;

  const hostName = (id: string | null | undefined) => hosts.find((h) => h.id === id)?.name ?? "";
  const gateName = (id: string | null | undefined) => gates.find((g) => g.id === id)?.name ?? "";
  const hallName = (id: string | null | undefined) => screenings.find((s) => s.id === id)?.name ?? "";

  const tally = (keyOf: (t: ReportTicket) => string, base: Line[] = []): Line[] => {
    const m = new Map(base.map((l) => [l.key, { ...l }]));
    for (const t of live) {
      const k = keyOf(t);
      const l = m.get(k) ?? { key: k, name: k, given: 0, in: 0 };
      l.given++;
      if (isIn(t)) l.in++;
      m.set(k, l);
    }
    return [...m.values()];
  };

  const halls = tally(
    (t) => t.screening_id,
    screenings.map((s) => ({ key: s.id, name: s.name, given: 0, in: 0, capacity: s.capacity })),
  );
  const sponsors = tally(
    (t) => t.guests?.host_id ?? "",
    hosts.map((h) => ({ key: h.id, name: h.name, given: 0, in: 0, quota: h.quota })),
  )
    .map((l) => (l.key ? l : { ...l, name: "" }))
    .sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || b.given - a.given || a.name.localeCompare(b.name));
  const categories = tally((t) => t.guests?.category || "General").sort((a, b) => b.given - a.given);

  const gateLines: Line[] = gates.map((g) => ({ key: g.id, name: g.name, given: 0, in: 0 }));
  for (const t of live.filter(isIn)) {
    const k = t.checked_in_gate ?? "";
    let l = gateLines.find((x) => x.key === k);
    if (!l) gateLines.push((l = { key: k, name: "", given: 0, in: 0 }));
    l.in++;
  }

  // arrivals in 15-minute slots, from the first check-in to the last
  const times = live.filter((t) => t.checked_in_at).map((t) => new Date(t.checked_in_at!).getTime()).sort((a, b) => a - b);
  const slot = SLOT_MIN * 60_000;
  const arrivals: Report["arrivals"] = [];
  if (times.length) {
    const start = Math.floor(times[0] / slot) * slot;
    const end = Math.floor(times[times.length - 1] / slot) * slot;
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: ev.time_zone, hour: "2-digit", minute: "2-digit", hour12: false });
    // cap the chart at 96 slots (24 hours) so a stray early test scan can't blow it up
    const first = Math.max(start, end - 95 * slot);
    for (let s = first; s <= end; s += slot) arrivals.push({ at: new Date(s).toISOString(), label: hm.format(s), n: 0 });
    for (const x of times) {
      const i = Math.floor((Math.floor(x / slot) * slot - first) / slot);
      if (i >= 0) arrivals[i].n++;
    }
  }
  const peak = arrivals.reduce<Report["peak"]>((p, a) => (a.n > (p?.n ?? 0) ? { label: a.label, n: a.n } : p), null);

  const issues = new Map<string, number>();
  for (const s of scans) issues.set(s.result, (issues.get(s.result) ?? 0) + 1);

  return {
    generatedAt: new Date().toISOString(),
    parties: partiesRes.count ?? 0,
    issued: live.length,
    checkedIn,
    toArrive: live.length - checkedIn,
    cancelled: tickets.length - live.length,
    pct: live.length ? Math.round((checkedIn / live.length) * 100) : 0,
    halls,
    sponsors,
    categories,
    gates: gateLines,
    arrivals,
    peak,
    firstIn: times.length ? new Date(times[0]).toISOString() : null,
    lastIn: times.length ? new Date(times[times.length - 1]).toISOString() : null,
    doorIssues: [...issues.entries()].map(([result, n]) => ({ result, n })).sort((a, b) => b.n - a.n),
    tickets,
    hostName,
    gateName,
    hallName,
  };
}
