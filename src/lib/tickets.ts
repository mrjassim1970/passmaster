import "server-only";
import QRCode from "qrcode";
import { db, must } from "./supabase";
import { buildQr, linkToken, sha256hex, ticketReference } from "./crypto";
import type { EventRow } from "./server";
import { siteUrl } from "./server";

export type Guest = {
  id: string; org_id: string; event_id: string; screening_id: string | null; host_id: string | null;
  name: string; phone: string | null; email: string | null; company: string | null; category: string;
  zone: string | null; language: "en" | "ar"; quantity: number; notes: string | null; link_version: number;
  source: string; deleted_at: string | null; created_at: string;
};
export type Ticket = {
  id: string; event_id: string; screening_id: string; guest_id: string; idx: number; plus_one_name: string | null;
  seat_id: string | null; reference: string; token_version: number; status: "active" | "checked_in" | "cancelled";
  checked_in_at: string | null; checked_in_gate: string | null;
};
export type Seat = { id: string; screening_id: string; row: string; number: number; label: string; zone: string; status: string };
export type Screening = {
  id: string; event_id: string; name: string; starts_at: string | null; doors_open: string | null; doors_close: string | null;
  seating_mode: "seated" | "free"; row_priority: string | null; sort: number; capacity: number | null; hall_id?: string | null;
  layout?: unknown; // seat plan copied from the hall (see lib/layout.ts)
};

export const guestLinkHash = (id: string, v: number) => sha256hex(linkToken("g", id, v));
export const guestLinkUrl = (id: string, v: number) => `${siteUrl()}/t/${linkToken("g", id, v)}`;
export const hostLinkHash = (id: string, v: number) => sha256hex(linkToken("h", id, v));
export const hostLinkUrl = (id: string, v: number) => `${siteUrl()}/h/${linkToken("h", id, v)}`;

export async function firstScreeningId(eventId: string): Promise<string | null> {
  const { data } = await db().from("screenings").select("id").eq("event_id", eventId).order("sort").order("created_at").limit(1);
  return data?.[0]?.id ?? null;
}

/** Creates missing tickets so each guest has `quantity` non-cancelled tickets. Returns number created. */
export async function issueTickets(ev: EventRow, guestIds?: string[]): Promise<number> {
  let q = db().from("guests").select("*").eq("event_id", ev.id).is("deleted_at", null);
  if (guestIds) q = q.in("id", guestIds);
  const guests = must(await q) as Guest[];
  if (!guests.length) return 0;
  const existing = must(
    await db().from("tickets").select("guest_id, idx, status").eq("event_id", ev.id).in("guest_id", guests.map((g) => g.id)),
  ) as Pick<Ticket, "guest_id" | "idx" | "status">[];
  const defaultScreening = await firstScreeningId(ev.id);
  if (!defaultScreening) throw new Error("Add a hall (screening) first.");

  const rows: Record<string, unknown>[] = [];
  for (const g of guests) {
    const mine = existing.filter((t) => t.guest_id === g.id);
    const live = mine.filter((t) => t.status !== "cancelled").length;
    let nextIdx = mine.reduce((a, t) => Math.max(a, t.idx), 0) + 1;
    for (let i = live; i < g.quantity; i++) {
      rows.push({
        org_id: ev.org_id,
        event_id: ev.id,
        screening_id: g.screening_id ?? defaultScreening,
        guest_id: g.id,
        idx: nextIdx++,
        reference: ticketReference(ev.code),
      });
    }
  }
  // Insert in chunks; on a (very unlikely) reference collision, retry that chunk with new references.
  let created = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await db().from("tickets").insert(chunk);
      if (!error) {
        created += chunk.length;
        break;
      }
      if (!error.message.includes("reference") || attempt === 2) throw new Error(error.message);
      chunk.forEach((r) => (r.reference = ticketReference(ev.code)));
    }
  }
  return created;
}

const CATEGORY_ORDER = ["vip", "press", "media", "sponsor"];
const catRank = (c: string) => {
  const i = CATEGORY_ORDER.indexOf(c.toLowerCase());
  return i < 0 ? CATEGORY_ORDER.length : i;
};

/**
 * Auto-allocate: each guest's unseated active tickets go to adjacent seats in one row,
 * within the guest's zone if set, best rows first. Held seats are used only for VIP guests.
 */
export async function allocateSeats(screening: Screening): Promise<{ seated: number; failed: string[] }> {
  const seats = must(await db().from("seats").select("*").eq("screening_id", screening.id)) as Seat[];
  const tickets = must(
    await db().from("tickets").select("*").eq("screening_id", screening.id).in("status", ["active", "checked_in"]),
  ) as Ticket[];
  const taken = new Set(tickets.filter((t) => t.seat_id).map((t) => t.seat_id!));
  const unseated = tickets.filter((t) => !t.seat_id && t.status === "active");
  if (!unseated.length) return { seated: 0, failed: [] };
  const guests = must(await db().from("guests").select("*").in("id", [...new Set(unseated.map((t) => t.guest_id))])) as Guest[];

  const priority = (screening.row_priority ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const rowRank = (r: string) => {
    const i = priority.indexOf(r.toUpperCase());
    return i < 0 ? priority.length : i;
  };
  const rows = new Map<string, Seat[]>();
  for (const s of seats) {
    if (!rows.has(s.row)) rows.set(s.row, []);
    rows.get(s.row)!.push(s);
  }
  for (const list of rows.values()) list.sort((a, b) => a.number - b.number);
  const rowNames = [...rows.keys()].sort((a, b) => rowRank(a) - rowRank(b) || a.localeCompare(b, "en", { numeric: true }));

  guests.sort((a, b) => catRank(a.category) - catRank(b.category) || a.created_at.localeCompare(b.created_at));
  const updates: { id: string; seat_id: string }[] = [];
  const failed: string[] = [];

  for (const g of guests) {
    const mine = unseated.filter((t) => t.guest_id === g.id).sort((a, b) => a.idx - b.idx);
    const n = mine.length;
    const isVip = g.category.toLowerCase() === "vip";
    const usable = (s: Seat) =>
      !taken.has(s.id) &&
      (s.status === "available" || (s.status === "held" && isVip)) &&
      (!g.zone || s.zone.toLowerCase() === g.zone.toLowerCase());
    let block: Seat[] | null = null;
    for (const r of rowNames) {
      const list = rows.get(r)!;
      for (let i = 0; i + n <= list.length && !block; i++) {
        const cand = list.slice(i, i + n);
        const contiguous = cand.every((s, k) => k === 0 || s.number === cand[k - 1].number + 1);
        if (contiguous && cand.every(usable)) block = cand;
      }
      if (block) break;
    }
    if (!block) {
      failed.push(g.name);
      continue;
    }
    block.forEach((s, k) => {
      taken.add(s.id);
      updates.push({ id: mine[k].id, seat_id: s.id });
    });
  }
  let seated = 0;
  for (const u of updates) {
    const { error } = await db().from("tickets").update({ seat_id: u.seat_id }).eq("id", u.id).is("seat_id", null);
    if (!error) seated++;
  }
  return { seated, failed };
}

export function qrString(ev: EventRow, t: Pick<Ticket, "id" | "token_version">): string {
  return buildQr(Number(ev.short_id), t.id, t.token_version, ev.signing_private_key_enc);
}

export async function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", errorCorrectionLevel: "Q", margin: 4, color: { dark: "#000000", light: "#ffffff" } });
}
