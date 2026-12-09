"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { assignableRoles, audit, can, PERMS, requireEvent, requireMember, siteUrl, type Member } from "@/lib/server";
import { encrypt, newEventKeys, randomShortId, randomToken, sha256hex, sixDigitPin } from "@/lib/crypto";
import { localInputToIso } from "@/lib/time";
import { allocateSeats, guestLinkHash, hostLinkHash, issueTickets, type Screening } from "@/lib/tickets";
import { layoutSeats, layoutTotal } from "@/lib/layout";
import { asEventType } from "@/lib/event-types";
import { cleanLayout } from "@/lib/venues";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => s(fd, k) || null;
const int = (fd: FormData, k: string, d: number) => {
  const n = parseInt(s(fd, k), 10);
  return Number.isFinite(n) ? n : d;
};
const lang = (v: string) => (v === "ar" ? "ar" : "en");
const enc = encodeURIComponent;

function done(path: string, msg?: string, isErr = false): never {
  revalidatePath(path);
  redirect(msg ? `${path}?${isErr ? "err" : "msg"}=${enc(msg)}` : path);
}
const evPath = (id: string, sub = "") => `/admin/events/${id}${sub}`;

type VenueRow = { id: string; name: string; address: string | null; map_url: string | null };
type HallRow = { id: string; venue_id: string; name: string; capacity: number | null; seating_mode: "seated" | "free"; layout: unknown };

async function pickVenue(orgId: string, id: string) {
  if (!id) return null;
  return (await db().from("venues").select("id,name,address,map_url").eq("id", id).eq("org_id", orgId).maybeSingle()).data as VenueRow | null;
}

async function pickHall(orgId: string, id: string, venueId: string | null) {
  if (!id || !venueId) return null;
  return (await db().from("venue_halls").select("id,venue_id,name,capacity,seating_mode,layout").eq("id", id).eq("org_id", orgId).eq("venue_id", venueId).maybeSingle())
    .data as HallRow | null;
}

/**
 * Copies a hall's seat layout onto a screening: the plan is stored on the screening (so later edits to the hall
 * don't change this event) and every numbered seat is created with its zone. Seats that already exist are kept.
 */
async function applyLayout(orgId: string, screeningId: string, raw: unknown) {
  const layout = cleanLayout(raw);
  if (!layout) return null;
  const seats = layoutSeats(layout).map((x) => ({ ...x, org_id: orgId, screening_id: screeningId }));
  for (let i = 0; i < seats.length; i += 500) {
    must(await db().from("seats").upsert(seats.slice(i, i + 500), { onConflict: "screening_id,label", ignoreDuplicates: true }));
  }
  must(
    await db()
      .from("screenings")
      .update({ layout, capacity: Math.min(layoutTotal(layout), 10000), seating_mode: seats.length ? "seated" : "free" })
      .eq("id", screeningId),
  );
  return { seats: seats.length, total: layoutTotal(layout) };
}

// ---------------- events ----------------

export async function createEvent(fd: FormData) {
  const m = await requireMember();
  if (!can(m, "events")) throw new Error("Not allowed");
  const code = s(fd, "code").toUpperCase();
  if (!/^[A-Z0-9]{2,5}$/.test(code)) done("/admin", "k:codePrefixHelp", true);
  const tz = "Asia/Kuwait";
  const keys = newEventKeys();
  const venue = await pickVenue(m.orgId, s(fd, "venue_id"));
  const hall = await pickHall(m.orgId, s(fd, "hall_id"), venue?.id ?? null);
  const ev = must(
    await db()
      .from("events")
      .insert({
        org_id: m.orgId,
        short_id: randomShortId(),
        code,
        name: s(fd, "name"),
        type: asEventType(s(fd, "type")),
        // only films have a film title
        movie_title: s(fd, "type") === "movie" ? opt(fd, "movie_title") : null,
        venue_id: venue?.id ?? null,
        venue: venue?.name ?? opt(fd, "venue"),
        address: venue?.address ?? null,
        map_url: venue?.map_url ?? null,
        starts_at: localInputToIso(s(fd, "starts_at"), tz),
        time_zone: tz,
        signing_public_key: keys.publicKey,
        signing_private_key_enc: keys.privateKeyEnc,
      })
      .select("id")
      .single(),
  ) as { id: string };
  const sc = must(
    await db()
      .from("screenings")
      .insert({
        org_id: m.orgId,
        event_id: ev.id,
        name: hall?.name ?? "Hall 1",
        hall_id: hall?.id ?? null,
        capacity: hall?.capacity ?? null,
        seating_mode: hall?.seating_mode ?? "seated",
        starts_at: localInputToIso(s(fd, "starts_at"), tz),
      })
      .select("id")
      .single(),
  ) as { id: string };
  if (hall?.layout) await applyLayout(m.orgId, sc.id, hall.layout);
  await audit(m.orgId, m.email, "event.create", { eventId: ev.id, entity: "event", entityId: ev.id });
  redirect(evPath(ev.id));
}

export async function updateEvent(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const venue = fd.has("venue_id") ? await pickVenue(m.orgId, s(fd, "venue_id")) : undefined;
  const switched = !!venue && venue.id !== ev.venue_id;
  const patch = {
    name: s(fd, "name") || ev.name,
    ...(fd.has("type") && { type: asEventType(s(fd, "type")) }),
    movie_title: opt(fd, "movie_title"),
    // picking a venue fills its name, address and map; the address and map can still be changed for this event
    ...(venue !== undefined && { venue_id: venue?.id ?? null }),
    venue: venue?.name ?? opt(fd, "venue") ?? (venue === null ? null : ev.venue),
    address: switched ? venue!.address : (opt(fd, "address") ?? venue?.address ?? null),
    map_url: switched ? venue!.map_url : (opt(fd, "map_url") ?? venue?.map_url ?? null),
    starts_at: localInputToIso(s(fd, "starts_at"), ev.time_zone),
    notes: opt(fd, "notes"),
    notes_ar: opt(fd, "notes_ar"),
    hosts_can_edit: fd.get("hosts_can_edit") === "on",
  };
  must(await db().from("events").update(patch).eq("id", ev.id));
  await audit(m.orgId, m.email, "event.update", { eventId: ev.id, entity: "event", entityId: ev.id, details: patch });
  done(evPath(ev.id), "k:saved");
}

export async function setEventStatus(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  if (!can(m, "events")) throw new Error("Not allowed");
  const status = s(fd, "status") === "closed" ? "closed" : "active";
  must(await db().from("events").update({ status }).eq("id", ev.id));
  if (status === "closed") {
    await db().from("devices").update({ revoked_at: new Date().toISOString() }).eq("event_id", ev.id).is("revoked_at", null);
  }
  await audit(m.orgId, m.email, `event.${status === "closed" ? "close" : "reopen"}`, { eventId: ev.id, entity: "event", entityId: ev.id });
  done(evPath(ev.id), "k:saved");
}

// ---------------- screenings ----------------

export async function saveScreening(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const hall = await pickHall(m.orgId, s(fd, "hall_id"), ev.venue_id);
  const row = {
    name: hall?.name ?? (s(fd, "name") || "Hall"),
    hall_id: hall?.id ?? null,
    starts_at: localInputToIso(s(fd, "starts_at"), ev.time_zone),
    doors_open: localInputToIso(s(fd, "doors_open"), ev.time_zone),
    doors_close: localInputToIso(s(fd, "doors_close"), ev.time_zone),
    seating_mode: s(fd, "seating_mode") === "free" ? "free" : "seated",
    row_priority: opt(fd, "row_priority"),
    capacity: (() => {
      const n = int(fd, "capacity", 0);
      return n >= 1 && n <= 10000 ? n : (hall?.capacity ?? null);
    })(),
  };
  const id = s(fd, "screening_id");
  if (id) must(await db().from("screenings").update(row).eq("id", id).eq("event_id", ev.id));
  else must(await db().from("screenings").insert({ ...row, org_id: ev.org_id, event_id: ev.id, sort: int(fd, "sort", 0) }));
  await audit(m.orgId, m.email, id ? "screening.update" : "screening.create", { eventId: ev.id, entity: "screening", details: row });
  done(evPath(ev.id), "k:saved");
}

// ---------------- seats ----------------

function expandRange(spec: string): string[] {
  const out: string[] = [];
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = /^([A-Za-z]+|\d+)\s*-\s*([A-Za-z]+|\d+)$/.exec(part);
    if (!m) {
      out.push(part.toUpperCase());
      continue;
    }
    const [a, b] = [m[1], m[2]];
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
      for (let i = +a; i <= +b; i++) out.push(String(i));
    } else if (a.length === 1 && b.length === 1) {
      const [x, y] = [a.toUpperCase().charCodeAt(0), b.toUpperCase().charCodeAt(0)];
      for (let c = x; c <= y; c++) out.push(String.fromCharCode(c));
    }
  }
  return out;
}

async function requireScreening(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const sc = must(await db().from("screenings").select("*").eq("id", s(fd, "screening_id")).eq("event_id", ev.id).single()) as Screening;
  return { m, ev, sc };
}

export async function generateSeats(fd: FormData) {
  const { m, ev, sc } = await requireScreening(fd);
  const rows = expandRange(s(fd, "rows"));
  const nums = expandRange(s(fd, "numbers")).map(Number).filter((n) => Number.isFinite(n));
  const zone = s(fd, "zone") || "General";
  const list = rows.flatMap((r) => nums.map((n) => ({ org_id: ev.org_id, screening_id: sc.id, row: r, number: n, label: `${r}${n}`, zone })));
  const path = evPath(ev.id, `/seats?s=${sc.id}`);
  if (!list.length || list.length > 3000) done(evPath(ev.id, "/seats"), "Check rows and seat numbers.", true);
  const { error } = await db().from("seats").upsert(list, { onConflict: "screening_id,label", ignoreDuplicates: true });
  if (error) done(evPath(ev.id, "/seats"), error.message, true);
  await audit(m.orgId, m.email, "seats.generate", { eventId: ev.id, entity: "screening", entityId: sc.id, details: { count: list.length, zone } });
  revalidatePath(evPath(ev.id, "/seats"));
  redirect(path);
}

export async function importSeats(fd: FormData) {
  const { m, ev, sc } = await requireScreening(fd);
  const list: Record<string, unknown>[] = [];
  for (const line of s(fd, "csv").split(/\r?\n/)) {
    const [row, num, zone, status] = line.split(/[,;\t]/).map((x) => x?.trim());
    if (!row || !num || !/^\d+$/.test(num)) continue; // skips header and bad lines
    const st = ["available", "blocked", "held"].includes((status ?? "").toLowerCase()) ? status!.toLowerCase() : "available";
    list.push({ org_id: ev.org_id, screening_id: sc.id, row: row.toUpperCase(), number: +num, label: `${row.toUpperCase()}${+num}`, zone: zone || "General", status: st });
  }
  if (!list.length) done(evPath(ev.id, "/seats"), "No seats found.", true);
  const { error } = await db().from("seats").upsert(list, { onConflict: "screening_id,label" });
  if (error) done(evPath(ev.id, "/seats"), error.message, true);
  await audit(m.orgId, m.email, "seats.import", { eventId: ev.id, entity: "screening", entityId: sc.id, details: { count: list.length } });
  revalidatePath(evPath(ev.id, "/seats"));
  redirect(evPath(ev.id, `/seats?s=${sc.id}`));
}

export async function loadHallLayout(fd: FormData) {
  const { m, ev, sc } = await requireScreening(fd);
  const hall = sc.hall_id ? await pickHall(m.orgId, sc.hall_id, ev.venue_id) : null;
  const path = evPath(ev.id, `/seats?s=${sc.id}`);
  if (!hall?.layout) done(path, "k:noLayout", true);
  const r = await applyLayout(m.orgId, sc.id, hall.layout);
  if (!r) done(path, "k:noLayout", true);
  await audit(m.orgId, m.email, "seats.layout", { eventId: ev.id, entity: "screening", entityId: sc.id, details: { hall: hall.name, ...r } });
  done(path, "k:layoutLoaded");
}

export async function cycleSeat(fd: FormData) {
  const { ev, sc } = await requireScreening(fd);
  const seat = must(await db().from("seats").select("id,status").eq("id", s(fd, "seat_id")).eq("screening_id", sc.id).single()) as { id: string; status: string };
  const next = seat.status === "available" ? "held" : seat.status === "held" ? "blocked" : "available";
  await db().from("seats").update({ status: next }).eq("id", seat.id);
  revalidatePath(evPath(ev.id, "/seats"));
  redirect(evPath(ev.id, `/seats?s=${sc.id}`));
}

export async function clearSeats(fd: FormData) {
  const { m, ev, sc } = await requireScreening(fd);
  const used = must(await db().from("tickets").select("seat_id").eq("screening_id", sc.id).not("seat_id", "is", null)) as { seat_id: string }[];
  let q = db().from("seats").delete().eq("screening_id", sc.id);
  if (used.length) q = q.not("id", "in", `(${used.map((u) => u.seat_id).join(",")})`);
  must(await q);
  await audit(m.orgId, m.email, "seats.clear", { eventId: ev.id, entity: "screening", entityId: sc.id });
  revalidatePath(evPath(ev.id, "/seats"));
  redirect(evPath(ev.id, `/seats?s=${sc.id}`));
}

export async function allocate(fd: FormData) {
  const { m, ev, sc } = await requireScreening(fd);
  const back = s(fd, "back") || evPath(ev.id, "/guests");
  if (sc.seating_mode === "free") done(back, "k:freeSeating");
  const r = await allocateSeats(sc);
  await audit(m.orgId, m.email, "seats.allocate", { eventId: ev.id, entity: "screening", entityId: sc.id, details: r });
  const msg = `Seated ${r.seated} tickets.` + (r.failed.length ? ` Could not seat together: ${r.failed.join(", ")}` : "");
  done(back, msg, r.failed.length > 0);
}

// ---------------- guests ----------------

const normPhone = (p: string | null) => {
  if (!p) return null;
  let d = p.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (/^\d{8}$/.test(d)) d = "+965" + d; // Kuwait local numbers
  return d || null;
};

async function hostByName(eventId: string) {
  const hosts = must(await db().from("hosts").select("id,name").eq("event_id", eventId)) as { id: string; name: string }[];
  return (name: string | null) => (name ? (hosts.find((h) => h.name.toLowerCase() === name.toLowerCase())?.id ?? null) : null);
}

export async function addGuest(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const id = crypto.randomUUID();
  const row = {
    id,
    org_id: ev.org_id,
    event_id: ev.id,
    name: s(fd, "name"),
    phone: normPhone(opt(fd, "phone")),
    email: opt(fd, "email")?.toLowerCase() ?? null,
    company: opt(fd, "company"),
    category: s(fd, "category") || "General",
    zone: opt(fd, "zone"),
    language: lang(s(fd, "language")),
    quantity: Math.min(50, Math.max(1, int(fd, "quantity", 1))),
    host_id: opt(fd, "host_id"),
    screening_id: opt(fd, "screening_id"),
    link_token_hash: guestLinkHash(id, 1),
  };
  if (!row.name) done(evPath(ev.id, "/guests"), "Name is required.", true);
  must(await db().from("guests").insert(row));
  await audit(m.orgId, m.email, "guest.create", { eventId: ev.id, entity: "guest", entityId: id, details: { name: row.name, quantity: row.quantity } });
  done(evPath(ev.id, "/guests"), "k:saved");
}

export async function importGuests(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const lines = s(fd, "csv").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) done(evPath(ev.id, "/guests"), "Paste a header line and at least one row.", true);
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const split = (l: string) => {
    // simple CSV with quotes
    const out: string[] = [];
    let cur = "", q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const col = (r: string[], k: string) => {
    const i = head.indexOf(k);
    return i >= 0 ? r[i]?.trim() || null : null;
  };
  const existing = must(await db().from("guests").select("name,phone,company").eq("event_id", ev.id).is("deleted_at", null)) as {
    name: string; phone: string | null; company: string | null;
  }[];
  const seen = new Set(existing.flatMap((g) => [g.phone ? `p:${g.phone}` : "", `n:${g.name.toLowerCase()}|${(g.company ?? "").toLowerCase()}`]).filter(Boolean));
  const findHost = await hostByName(ev.id);
  const screenings = must(await db().from("screenings").select("id,name").eq("event_id", ev.id)) as { id: string; name: string }[];
  const rows: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const l of lines.slice(1)) {
    const r = split(l);
    const name = col(r, "name");
    if (!name) continue;
    const phone = normPhone(col(r, "phone"));
    const keyN = `n:${name.toLowerCase()}|${(col(r, "company") ?? "").toLowerCase()}`;
    if ((phone && seen.has(`p:${phone}`)) || seen.has(keyN)) {
      skipped++;
      continue;
    }
    if (phone) seen.add(`p:${phone}`);
    seen.add(keyN);
    const id = crypto.randomUUID();
    const hall = col(r, "hall");
    rows.push({
      id,
      org_id: ev.org_id,
      event_id: ev.id,
      name,
      phone,
      email: col(r, "email")?.toLowerCase() ?? null,
      company: col(r, "company"),
      category: col(r, "category") ?? "General",
      zone: col(r, "zone"),
      language: lang(col(r, "language") ?? ""),
      quantity: Math.min(50, Math.max(1, parseInt(col(r, "quantity") ?? "1", 10) || 1)),
      host_id: findHost(col(r, "host")),
      screening_id: hall ? (screenings.find((x) => x.name.toLowerCase() === hall.toLowerCase())?.id ?? null) : null,
      source: "import",
      link_token_hash: guestLinkHash(id, 1),
    });
  }
  for (let i = 0; i < rows.length; i += 500) must(await db().from("guests").insert(rows.slice(i, i + 500)));
  await audit(m.orgId, m.email, "guest.import", { eventId: ev.id, entity: "event", entityId: ev.id, details: { imported: rows.length, skipped } });
  done(evPath(ev.id, "/guests"), `Imported ${rows.length} guests. Skipped ${skipped} duplicates.`);
}

async function requireGuest(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const g = must(await db().from("guests").select("*").eq("id", s(fd, "guest_id")).eq("event_id", ev.id).single()) as {
    id: string; name: string; link_version: number; quantity: number; screening_id: string | null;
  };
  return { m, ev, g };
}

export async function updateGuest(fd: FormData) {
  const { m, ev, g } = await requireGuest(fd);
  const patch = {
    name: s(fd, "name") || g.name,
    phone: normPhone(opt(fd, "phone")),
    email: opt(fd, "email")?.toLowerCase() ?? null,
    company: opt(fd, "company"),
    category: s(fd, "category") || "General",
    zone: opt(fd, "zone"),
    language: lang(s(fd, "language")),
    quantity: Math.min(50, Math.max(1, int(fd, "quantity", g.quantity))),
    host_id: opt(fd, "host_id"),
    screening_id: opt(fd, "screening_id"),
    notes: opt(fd, "notes"),
  };
  must(await db().from("guests").update(patch).eq("id", g.id));
  if (patch.screening_id && patch.screening_id !== g.screening_id) {
    // moved to another hall: active tickets follow and need a new seat
    await db().from("tickets").update({ screening_id: patch.screening_id, seat_id: null }).eq("guest_id", g.id).eq("status", "active").neq("screening_id", patch.screening_id);
  }
  await audit(m.orgId, m.email, "guest.update", { eventId: ev.id, entity: "guest", entityId: g.id, details: patch });
  done(evPath(ev.id, `/guests/${g.id}`), "k:saved");
}

export async function deleteGuest(fd: FormData) {
  const { m, ev, g } = await requireGuest(fd);
  await db().from("tickets").update({ status: "cancelled", seat_id: null }).eq("guest_id", g.id).eq("status", "active");
  must(await db().from("guests").update({ deleted_at: new Date().toISOString(), link_token_hash: null }).eq("id", g.id));
  await audit(m.orgId, m.email, "guest.delete", { eventId: ev.id, entity: "guest", entityId: g.id, details: { name: g.name } });
  done(evPath(ev.id, "/guests"), "k:saved");
}

export async function newGuestLink(fd: FormData) {
  const { m, ev, g } = await requireGuest(fd);
  const v = g.link_version + 1;
  must(await db().from("guests").update({ link_version: v, link_token_hash: guestLinkHash(g.id, v) }).eq("id", g.id));
  await audit(m.orgId, m.email, "guest.new_link", { eventId: ev.id, entity: "guest", entityId: g.id });
  done(evPath(ev.id, `/guests/${g.id}`), "k:saved");
}

export async function issueGuestTickets(fd: FormData) {
  const { m, ev, g } = await requireGuest(fd);
  const n = await issueTickets(ev, [g.id]);
  await audit(m.orgId, m.email, "tickets.issue", { eventId: ev.id, entity: "guest", entityId: g.id, details: { created: n } });
  done(evPath(ev.id, `/guests/${g.id}`), `Issued ${n} tickets.`);
}

export async function issueAllTickets(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  let n = 0;
  try {
    n = await issueTickets(ev);
  } catch (e) {
    done(evPath(ev.id, "/guests"), (e as Error).message, true);
  }
  await audit(m.orgId, m.email, "tickets.issue_all", { eventId: ev.id, entity: "event", entityId: ev.id, details: { created: n } });
  done(evPath(ev.id, "/guests"), `Issued ${n} tickets.`);
}

// ---------------- tickets ----------------

async function requireTicket(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const tk = must(await db().from("tickets").select("*").eq("id", s(fd, "ticket_id")).eq("event_id", ev.id).single()) as {
    id: string; guest_id: string; screening_id: string; status: string; token_version: number; checked_in_at: string | null; seat_id: string | null;
  };
  return { m, ev, tk, back: evPath(ev.id, `/guests/${tk.guest_id}`) };
}

export async function setPlusOne(fd: FormData) {
  const { m, ev, tk, back } = await requireTicket(fd);
  await db().from("tickets").update({ plus_one_name: opt(fd, "plus_one_name") }).eq("id", tk.id);
  await audit(m.orgId, m.email, "ticket.plus_one", { eventId: ev.id, entity: "ticket", entityId: tk.id });
  done(back, "k:saved");
}

export async function cancelTicket(fd: FormData) {
  const { m, ev, tk, back } = await requireTicket(fd);
  if (tk.status !== "active") done(back, "Only active tickets can be cancelled.", true);
  await db().from("tickets").update({ status: "cancelled", seat_id: null }).eq("id", tk.id).eq("status", "active");
  await audit(m.orgId, m.email, "ticket.cancel", { eventId: ev.id, entity: "ticket", entityId: tk.id, reason: opt(fd, "reason") ?? undefined });
  done(back, "k:saved");
}

export async function reissueTicket(fd: FormData) {
  const { m, ev, tk, back } = await requireTicket(fd);
  if (tk.status === "checked_in") done(back, "Ticket is already checked in.", true);
  if (tk.status === "cancelled") {
    // reactivate: seat is cleared, needs allocation again
    await db().from("tickets").update({ status: "active", token_version: tk.token_version + 1 }).eq("id", tk.id);
  } else {
    await db().from("tickets").update({ token_version: tk.token_version + 1 }).eq("id", tk.id);
  }
  await audit(m.orgId, m.email, "ticket.reissue", { eventId: ev.id, entity: "ticket", entityId: tk.id, details: { token_version: tk.token_version + 1 } });
  done(back, "k:saved");
}

export async function changeSeat(fd: FormData) {
  const { m, ev, tk, back } = await requireTicket(fd);
  const label = s(fd, "seat_label").toUpperCase().replace(/[\s-]/g, "");
  let seatId: string | null = null;
  if (label) {
    const seat = (await db().from("seats").select("id").eq("screening_id", tk.screening_id).eq("label", label).maybeSingle()).data as { id: string } | null;
    if (!seat) done(back, `Seat ${label} not found.`, true);
    seatId = seat.id;
  }
  const { error } = await db().from("tickets").update({ seat_id: seatId }).eq("id", tk.id);
  if (error) done(back, error.message.includes("tickets_one_per_seat") ? `Seat ${label} is taken.` : error.message, true);
  await audit(m.orgId, m.email, "ticket.seat", { eventId: ev.id, entity: "ticket", entityId: tk.id, details: { from: tk.seat_id, to: seatId } });
  done(back, "k:saved");
}

export async function undoCheckin(fd: FormData) {
  const { m, ev, tk, back } = await requireTicket(fd);
  const reason = s(fd, "reason");
  if (!reason) done(back, "A reason is required.", true);
  if (tk.status !== "checked_in" || !tk.checked_in_at || Date.now() - new Date(tk.checked_in_at).getTime() > 10 * 60 * 1000)
    done(back, "k:undoWindow", true);
  await db().from("tickets").update({ status: "active", checked_in_at: null, checked_in_gate: null, checked_in_device: null }).eq("id", tk.id);
  await audit(m.orgId, m.email, "ticket.undo_checkin", { eventId: ev.id, entity: "ticket", entityId: tk.id, reason });
  done(back, "k:saved");
}

// ---------------- hosts / sponsors ----------------

export async function addHost(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const id = crypto.randomUUID();
  const row = {
    id,
    org_id: ev.org_id,
    event_id: ev.id,
    name: s(fd, "name"),
    contact: opt(fd, "contact"),
    quota: Math.max(0, int(fd, "quota", 20)),
    category: s(fd, "category") || "Sponsor",
    zone: opt(fd, "zone"),
    screening_id: opt(fd, "screening_id"),
    language: lang(s(fd, "language")),
    link_token_hash: hostLinkHash(id, 1),
  };
  if (!row.name) done(evPath(ev.id, "/hosts"), "Name is required.", true);
  must(await db().from("hosts").insert(row));
  await audit(m.orgId, m.email, "host.create", { eventId: ev.id, entity: "host", entityId: id, details: { name: row.name, quota: row.quota } });
  done(evPath(ev.id, "/hosts"), "k:saved");
}

export async function updateHost(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const id = s(fd, "host_id");
  const patch = {
    name: s(fd, "name"),
    contact: opt(fd, "contact"),
    quota: Math.max(0, int(fd, "quota", 20)),
    category: s(fd, "category") || "Sponsor",
    zone: opt(fd, "zone"),
    screening_id: opt(fd, "screening_id"),
    language: lang(s(fd, "language")),
  };
  must(await db().from("hosts").update(patch).eq("id", id).eq("event_id", ev.id));
  // keep the host's guests in line with category / zone / hall
  await db().from("guests").update({ category: patch.category, zone: patch.zone, screening_id: patch.screening_id }).eq("host_id", id).is("deleted_at", null);
  await audit(m.orgId, m.email, "host.update", { eventId: ev.id, entity: "host", entityId: id, details: patch });
  done(evPath(ev.id, "/hosts"), "k:saved");
}

export async function newHostLink(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const h = must(await db().from("hosts").select("id,link_version").eq("id", s(fd, "host_id")).eq("event_id", ev.id).single()) as { id: string; link_version: number };
  const v = h.link_version + 1;
  await db().from("hosts").update({ link_version: v, link_token_hash: hostLinkHash(h.id, v) }).eq("id", h.id);
  await audit(m.orgId, m.email, "host.new_link", { eventId: ev.id, entity: "host", entityId: h.id });
  done(evPath(ev.id, "/hosts"), "k:saved");
}

// ---------------- gates & devices ----------------

export async function addGate(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const hall = await pickHall(m.orgId, s(fd, "hall_id"), ev.venue_id);
  const name = s(fd, "name") || hall?.name || s(fd, "preset") || "Main entrance";
  must(await db().from("gates").insert({ org_id: ev.org_id, event_id: ev.id, name, hall_id: hall?.id ?? null }));
  await audit(m.orgId, m.email, "gate.create", { eventId: ev.id, entity: "gate", details: { name } });
  done(evPath(ev.id, "/gates"), "k:saved");
}

export async function newPin(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const gateId = s(fd, "gate_id");
  const hours = Math.min(72, Math.max(1, int(fd, "hours", 24)));
  for (let i = 0; i < 5; i++) {
    const pin = sixDigitPin();
    const { error } = await db()
      .from("gates")
      .update({ join_code_hash: sha256hex(`pin:${pin}`), join_code_enc: encrypt(pin), join_code_expires_at: new Date(Date.now() + hours * 3600e3).toISOString() })
      .eq("id", gateId)
      .eq("event_id", ev.id);
    if (!error) break;
  }
  await audit(m.orgId, m.email, "gate.new_pin", { eventId: ev.id, entity: "gate", entityId: gateId });
  done(evPath(ev.id, "/gates"));
}

export async function revokeDevice(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const id = s(fd, "device_id");
  await db().from("devices").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("event_id", ev.id);
  await audit(m.orgId, m.email, "device.revoke", { eventId: ev.id, entity: "device", entityId: id });
  done(evPath(ev.id, "/gates"));
}

export async function openScannerHere(fd: FormData) {
  const { m, ev } = await requireEvent(s(fd, "event_id"), true);
  const gate = must(await db().from("gates").select("id").eq("id", s(fd, "gate_id")).eq("event_id", ev.id).single()) as { id: string };
  const token = randomToken();
  must(
    await db().from("devices").insert({
      org_id: ev.org_id,
      event_id: ev.id,
      gate_id: gate.id,
      staff_name: m.email.split("@")[0],
      user_id: m.userId,
      token_hash: sha256hex(token),
    }),
  );
  await setDeviceCookie(token);
  redirect("/scan");
}

async function setDeviceCookie(token: string) {
  (await cookies()).set("pm_dev", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 72 });
}

// ---------------- team ----------------

export async function inviteMember(fd: FormData) {
  const m = await requireMember();
  const allowed = assignableRoles(m);
  if (!allowed.length) throw new Error("Not allowed");
  const email = s(fd, "email").toLowerCase();
  const role = (allowed as string[]).includes(s(fd, "role")) ? s(fd, "role") : "event_manager";
  const { data, error } = await db().auth.admin.inviteUserByEmail(email, { redirectTo: `${siteUrl()}/auth/accept` });
  let userId = data?.user?.id;
  if (error) {
    // existing user: look them up and just add the membership
    const list = await db().auth.admin.listUsers({ perPage: 1000 });
    userId = list.data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (!userId) done("/admin/team", error.message, true);
  }
  await mayManage(m, userId!);
  must(await db().from("memberships").upsert({ user_id: userId, org_id: m.orgId, role }, { onConflict: "user_id,org_id" }));
  await audit(m.orgId, m.email, "member.invite", { entity: "user", entityId: userId, details: { email, role } });
  done("/admin/team", "k:inviteSent");
}

/** Stops anyone from changing themselves, and Admins from changing the Super admin or another Admin. */
async function mayManage(m: Member, uid: string) {
  if (uid === m.userId) done("/admin/team", "k:notYourself", true);
  const { data } = await db().from("memberships").select("role").eq("user_id", uid).eq("org_id", m.orgId).maybeSingle();
  if (data && !(assignableRoles(m) as string[]).includes(data.role)) done("/admin/team", "k:superOnly", true);
}

export async function changeRole(fd: FormData) {
  const m = await requireMember();
  if (!assignableRoles(m).length) throw new Error("Not allowed");
  const uid = s(fd, "user_id");
  const role = s(fd, "role");
  await mayManage(m, uid);
  if (!(assignableRoles(m) as string[]).includes(role)) done("/admin/team", "k:superOnly", true);
  must(await db().from("memberships").update({ role }).eq("user_id", uid).eq("org_id", m.orgId));
  await audit(m.orgId, m.email, "member.role", { entity: "user", entityId: uid, details: { role } });
  done("/admin/team", "k:saved");
}

/** Super admin only: the extra powers of one Admin. */
export async function savePerms(fd: FormData) {
  const m = await requireMember();
  if (m.role !== "owner") throw new Error("Not allowed");
  const uid = s(fd, "user_id");
  const perms = PERMS.filter((p) => fd.get(`perm_${p}`) === "on");
  must(await db().from("memberships").update({ perms }).eq("user_id", uid).eq("org_id", m.orgId).eq("role", "org_admin"));
  await audit(m.orgId, m.email, "member.perms", { entity: "user", entityId: uid, details: { perms } });
  done("/admin/team", "k:saved");
}

export async function removeMember(fd: FormData) {
  const m = await requireMember();
  if (!assignableRoles(m).length) throw new Error("Not allowed");
  const uid = s(fd, "user_id");
  await mayManage(m, uid);
  await db().from("memberships").delete().eq("user_id", uid).eq("org_id", m.orgId);
  await audit(m.orgId, m.email, "member.remove", { entity: "user", entityId: uid });
  done("/admin/team", "k:saved");
}

