import "server-only";
import { db, must } from "./supabase";
import { ticketReference } from "./crypto";
import { guestLinkHash, type Seat, type Screening } from "./tickets";
import type { EventRow } from "./server";

export const MAX_BATCH = 500;

export type Batch = {
  id: string; event_id: string; screening_id: string; host_id: string | null; guest_id: string; label: string;
  serial_from: number; serial_to: number; seats_spec: string | null; created_by: string | null; created_at: string; cancelled_at: string | null;
};

/**
 * Parses "G1-G20", "G1-20", "G5", "G" (whole row) and comma lists into seat labels, in the order given.
 * Returns the labels plus any parts that could not be read.
 */
export function parseSeatSpec(spec: string, seats: Seat[]): { labels: string[]; bad: string[] } {
  const byRow = new Map<string, Seat[]>();
  for (const s of seats) byRow.set(s.row.toUpperCase(), [...(byRow.get(s.row.toUpperCase()) ?? []), s]);
  for (const l of byRow.values()) l.sort((a, b) => a.number - b.number);
  const labels: string[] = [];
  const bad: string[] = [];
  for (const raw of spec.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = raw.replace(/\s+/g, "").toUpperCase().match(/^([A-Z]+)(\d+)?(?:-(?:([A-Z]+))?(\d+))?$/);
    if (!m) {
      bad.push(raw);
      continue;
    }
    const [, row, a, row2, b] = m;
    const list = byRow.get(row);
    if (!list || (row2 && row2 !== row)) {
      bad.push(raw);
      continue;
    }
    if (!a) {
      labels.push(...list.map((s) => s.label));
      continue;
    }
    const from = Number(a);
    const to = b ? Number(b) : from;
    if (to < from) {
      bad.push(raw);
      continue;
    }
    for (let n = from; n <= to; n++) {
      const s = list.find((x) => x.number === n);
      if (s) labels.push(s.label);
      else bad.push(`${row}${n}`);
    }
  }
  return { labels: [...new Set(labels)], bad };
}

/** Best free seats, best rows first, left to right, so a batch sits together where possible. */
function bestFreeSeats(screening: Screening, seats: Seat[], taken: Set<string>, n: number): Seat[] {
  const priority = (screening.row_priority ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const rank = (r: string) => {
    const i = priority.indexOf(r.toUpperCase());
    return i < 0 ? priority.length : i;
  };
  return seats
    .filter((s) => s.status === "available" && !taken.has(s.id))
    .sort((a, b) => rank(a.row) - rank(b.row) || a.row.localeCompare(b.row, "en", { numeric: true }) || a.number - b.number)
    .slice(0, n);
}

export async function nextFreeSerial(eventId: string): Promise<number> {
  const { data } = await db().from("tickets").select("serial").eq("event_id", eventId).not("serial", "is", null).in("status", ["active", "checked_in"]).order("serial", { ascending: false }).limit(1);
  return ((data?.[0]?.serial as number | undefined) ?? 0) + 1;
}

export type BatchInput = {
  ev: EventRow;
  actor: string;
  screeningId: string;
  hostId: string | null;
  guestName: string | null;
  from: number;
  to: number;
  seatSpec: string;
};

/** Creates a batch: one holder guest, `to - from + 1` numbered tickets, seated as asked. Returns an error text or the count. */
export async function createBatch(input: BatchInput): Promise<{ ok: true; count: number; batchId: string } | { ok: false; error: string }> {
  const { ev } = input;
  const count = input.to - input.from + 1;
  if (!Number.isInteger(input.from) || !Number.isInteger(input.to) || input.from < 1 || count < 1 || count > MAX_BATCH) {
    return { ok: false, error: `Check the numbers: From must be 1 or more, To must be at least From, and at most ${MAX_BATCH} per batch.` };
  }
  const screening = must(await db().from("screenings").select("*").eq("id", input.screeningId).eq("event_id", ev.id).maybeSingle()) as Screening | null;
  if (!screening) return { ok: false, error: "Pick a hall." };
  if (screening.capacity) {
    // numbers run 1..capacity, and the hall can't hold more tickets than places
    if (input.to > screening.capacity) {
      return { ok: false, error: `${screening.name} has ${screening.capacity} places: use numbers 1–${screening.capacity}.` };
    }
    const { count: live } = await db().from("tickets").select("id", { count: "exact", head: true }).eq("screening_id", screening.id).in("status", ["active", "checked_in"]);
    if ((live ?? 0) + count > screening.capacity) {
      return { ok: false, error: `${screening.name} is full: ${live ?? 0} of ${screening.capacity} places are already given out.` };
    }
  }

  type HostLite = { id: string; name: string; category: string; zone: string | null };
  let host: HostLite | null = null;
  if (input.hostId) {
    host = must(await db().from("hosts").select("id,name,category,zone").eq("id", input.hostId).eq("event_id", ev.id).maybeSingle()) as HostLite | null;
    if (!host) return { ok: false, error: "Pick a sponsor." };
  } else if (!input.guestName) {
    return { ok: false, error: "Pick a sponsor or type a guest name." };
  }

  // numbers must be free
  const clash = must(
    await db().from("tickets").select("serial").eq("event_id", ev.id).gte("serial", input.from).lte("serial", input.to).in("status", ["active", "checked_in"]),
  ) as { serial: number }[];
  if (clash.length) {
    const list = clash.map((c) => c.serial).sort((a, b) => a - b);
    return { ok: false, error: `Numbers already used: ${list.slice(0, 10).join(", ")}${list.length > 10 ? "…" : ""}. Next free number: ${await nextFreeSerial(ev.id)}.` };
  }

  // seats
  let seatIds: (string | null)[] = Array(count).fill(null);
  if (screening.seating_mode === "seated") {
    const seats = must(await db().from("seats").select("*").eq("screening_id", screening.id)) as Seat[];
    if (!seats.length) return { ok: false, error: "This hall has no seat map yet. Add seats first (Seats tab)." };
    const live = must(await db().from("tickets").select("seat_id").eq("screening_id", screening.id).in("status", ["active", "checked_in"]).not("seat_id", "is", null)) as { seat_id: string }[];
    const taken = new Set(live.map((t) => t.seat_id));
    let chosen: Seat[];
    if (input.seatSpec.trim()) {
      const { labels, bad } = parseSeatSpec(input.seatSpec, seats);
      if (bad.length) return { ok: false, error: `These seats don't exist: ${bad.slice(0, 10).join(", ")}` };
      if (labels.length !== count) return { ok: false, error: `You picked ${labels.length} seats for ${count} tickets (No. ${input.from}–${input.to}).` };
      const byLabel = new Map(seats.map((s) => [s.label, s]));
      chosen = labels.map((l) => byLabel.get(l)!);
      const busy = chosen.filter((s) => taken.has(s.id) || s.status === "blocked");
      if (busy.length) return { ok: false, error: `Already taken or blocked: ${busy.slice(0, 15).map((s) => s.label).join(", ")}` };
    } else {
      chosen = bestFreeSeats(screening, seats, taken, count);
      if (chosen.length < count) return { ok: false, error: `Only ${chosen.length} free seats left in ${screening.name}.` };
    }
    seatIds = chosen.map((s) => s.id);
  }

  const range = `${String(input.from).padStart(3, "0")}–${String(input.to).padStart(3, "0")}`;
  const label = `${host ? host.name : input.guestName} · ${range}`;
  const guestId = crypto.randomUUID();
  must(
    await db().from("guests").insert({
      id: guestId,
      org_id: ev.org_id,
      event_id: ev.id,
      screening_id: screening.id,
      host_id: host?.id ?? null,
      name: label,
      category: host ? host.category || "Sponsor" : "General",
      zone: host?.zone ?? null,
      quantity: count,
      source: "batch",
      link_token_hash: guestLinkHash(guestId, 1),
    }),
  );
  const batch = must(
    await db()
      .from("ticket_batches")
      .insert({
        org_id: ev.org_id,
        event_id: ev.id,
        screening_id: screening.id,
        host_id: host?.id ?? null,
        guest_id: guestId,
        label,
        serial_from: input.from,
        serial_to: input.to,
        seats_spec: input.seatSpec.trim() || null,
        created_by: input.actor,
      })
      .select("id")
      .single(),
  ) as { id: string };

  const rows = Array.from({ length: count }, (_, i) => ({
    org_id: ev.org_id,
    event_id: ev.id,
    screening_id: screening.id,
    guest_id: guestId,
    idx: i + 1,
    seat_id: seatIds[i],
    serial: input.from + i,
    batch_id: batch.id,
    reference: ticketReference(ev.code),
  }));
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await db().from("tickets").insert(rows);
    if (!error) return { ok: true, count, batchId: batch.id };
    if (!error.message.includes("reference") || attempt === 2) {
      // roll back the holder records so nothing half-made is left behind
      await db().from("ticket_batches").delete().eq("id", batch.id);
      await db().from("guests").delete().eq("id", guestId);
      const msg = error.message.includes("tickets_one_per_seat")
        ? "Someone took one of these seats a moment ago. Try again."
        : error.message.includes("tickets_event_serial")
          ? "One of these numbers was just used. Try again."
          : error.message;
      return { ok: false, error: msg };
    }
    rows.forEach((r) => (r.reference = ticketReference(ev.code)));
  }
  return { ok: false, error: "Could not create tickets." };
}
