"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, requireMember } from "@/lib/server";
import { canManageVenues, type Hall, type Venue } from "@/lib/venues";
import { layoutTotal, parseLayout, seatedTotal, textToRows, type Layout } from "@/lib/layout";
import { VENUE_PRESETS } from "@/lib/venue-presets";
import { asVenueType } from "@/lib/event-types";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => s(fd, k) || null;
const PATH = "/admin/venues";

function done(msg: string, isErr = false): never {
  revalidatePath("/admin", "layout");
  redirect(`${PATH}?${isErr ? "err" : "msg"}=${encodeURIComponent(msg)}`);
}

async function requireManager() {
  const m = await requireMember();
  if (!canManageVenues(m)) redirect("/admin");
  return m;
}

const capacity = (fd: FormData) => {
  const n = parseInt(s(fd, "capacity"), 10);
  return n >= 1 && n <= 10000 ? n : null;
};

export async function saveVenue(fd: FormData) {
  const m = await requireManager();
  const id = s(fd, "venue_id");
  const row = { name: s(fd, "name").slice(0, 120), address: opt(fd, "address"), map_url: opt(fd, "map_url"), type: asVenueType(s(fd, "type")) };
  if (!row.name) done("k:venueName", true);
  const { error } = id
    ? await db().from("venues").update(row).eq("id", id).eq("org_id", m.orgId)
    : await db().from("venues").insert({ ...row, org_id: m.orgId });
  if (error) done(error.code === "23505" ? "k:venueTaken" : error.message, true);
  // keep the events that use this venue in step
  if (id) must(await db().from("events").update({ venue: row.name, address: row.address, map_url: row.map_url }).eq("venue_id", id).eq("org_id", m.orgId));
  await audit(m.orgId, m.email, id ? "venue.update" : "venue.create", { entity: "venue", entityId: id || undefined, details: row });
  done("k:saved");
}

export async function deleteVenue(fd: FormData) {
  const m = await requireManager();
  const id = s(fd, "venue_id");
  const { count } = await db().from("events").select("id", { count: "exact", head: true }).eq("venue_id", id);
  if (count) done("k:venueInUse", true);
  must(await db().from("venues").delete().eq("id", id).eq("org_id", m.orgId));
  await audit(m.orgId, m.email, "venue.delete", { entity: "venue", entityId: id });
  done("k:deleted");
}

export async function saveHall(fd: FormData) {
  const m = await requireManager();
  const venue = must(await db().from("venues").select("id,name,address,map_url").eq("id", s(fd, "venue_id")).eq("org_id", m.orgId).maybeSingle()) as Venue | null;
  if (!venue) redirect(PATH);
  const id = s(fd, "hall_id");
  // a hall with a seat layout takes its capacity and seating from the layout
  const saved = id ? ((await db().from("venue_halls").select("layout").eq("id", id).eq("venue_id", venue.id).maybeSingle()).data as { layout: unknown } | null) : null;
  const plan = saved?.layout ? parseLayout(saved.layout) : null;
  const fromPlan = plan && "layout" in plan ? layoutHallFields(plan.layout) : null;
  const row = {
    name: s(fd, "name").slice(0, 60),
    capacity: fromPlan?.capacity ?? capacity(fd),
    seating_mode: fromPlan?.seating_mode ?? (s(fd, "seating_mode") === "seated" ? "seated" : "free"),
    sort: parseInt(s(fd, "sort"), 10) || 0,
  } as const;
  if (!row.name) done("k:screeningName", true);
  const res = id
    ? await db().from("venue_halls").update(row).eq("id", id).eq("venue_id", venue.id)
    : await db().from("venue_halls").insert({ ...row, org_id: m.orgId, venue_id: venue.id });
  if (res.error) done(res.error.code === "23505" ? "k:hallTaken" : res.error.message, true);
  if (id) {
    // a renamed hall is renamed everywhere it is used; capacity follows on events that are still running
    const { data: evs } = await db().from("events").select("id").eq("venue_id", venue.id).eq("status", "active");
    const active = ((evs ?? []) as { id: string }[]).map((e) => e.id);
    must(await db().from("gates").update({ name: row.name }).eq("hall_id", id));
    if (active.length) must(await db().from("screenings").update({ name: row.name, capacity: row.capacity }).eq("hall_id", id).in("event_id", active));
  }
  await audit(m.orgId, m.email, id ? "hall.update" : "hall.create", { entity: "venue_hall", entityId: id || undefined, details: { venue: venue.name, ...row } });
  done("k:saved");
}

// ---------------- seat layouts ----------------

/** Hall size and seating follow its layout: numbered seats make it "seated", the total becomes its capacity. */
const layoutHallFields = (l: Layout) => ({
  layout: l,
  capacity: Math.min(layoutTotal(l), 10000),
  seating_mode: seatedTotal(l) > 0 ? ("seated" as const) : ("free" as const),
});

/** Adds a ready-made venue (JACC, The Arena …) with its halls and seat plans; halls that already exist keep their own plan. */
export async function addPresetVenue(fd: FormData) {
  const m = await requireManager();
  const p = VENUE_PRESETS.find((x) => x.key === s(fd, "preset"));
  if (!p) done("k:pickVenue", true);
  let venue = must(await db().from("venues").select("id").eq("org_id", m.orgId).eq("name", p.name).maybeSingle()) as { id: string } | null;
  if (!venue) venue = must(await db().from("venues").insert({ org_id: m.orgId, name: p.name, type: p.type, address: p.address, map_url: p.map_url }).select("id").single()) as { id: string };
  const existing = new Set((must(await db().from("venue_halls").select("name").eq("venue_id", venue.id)) as { name: string }[]).map((h) => h.name));
  const add = p.halls.filter((h) => !existing.has(h.name));
  if (add.length)
    must(await db().from("venue_halls").insert(add.map((h, i) => ({ org_id: m.orgId, venue_id: venue.id, name: h.name, sort: existing.size + i, ...layoutHallFields(h.layout) }))));
  await audit(m.orgId, m.email, "venue.preset", { entity: "venue", entityId: venue.id, details: { preset: p.key, halls: add.map((h) => h.name) } });
  done("k:saved");
}

/** Saves the layout editor: one block of fields per zone; a zone with an empty name is removed. */
export async function saveHallLayout(fd: FormData) {
  const m = await requireManager();
  const id = s(fd, "hall_id");
  const back = `/admin/venues/halls/${id}`;
  const hall = must(await db().from("venue_halls").select("id,name").eq("id", id).eq("org_id", m.orgId).maybeSingle()) as { id: string; name: string } | null;
  if (!hall) redirect(PATH);
  const names = fd.getAll("zone_name").map(String);
  const zones: unknown[] = [];
  for (const [i, name] of names.entries()) {
    if (!name.trim()) continue;
    const kind = String(fd.getAll("zone_kind")[i]) === "standing" ? "standing" : "seated";
    const color = String(fd.getAll("zone_color")[i] ?? "");
    if (kind === "standing") {
      zones.push({ name, color, kind, capacity: Number(fd.getAll("zone_capacity")[i]) });
      continue;
    }
    const r = textToRows(String(fd.getAll("zone_rows")[i] ?? ""));
    if ("error" in r) back_err(back, `${name}: ${r.error}`);
    zones.push({ name, color, kind, rows: r.rows });
  }
  const parsed = parseLayout({ zones, note: s(fd, "note") });
  if ("error" in parsed) back_err(back, parsed.error);
  must(await db().from("venue_halls").update(layoutHallFields(parsed.layout)).eq("id", hall.id));
  await audit(m.orgId, m.email, "hall.layout", { entity: "venue_hall", entityId: hall.id, details: { name: hall.name, seats: seatedTotal(parsed.layout), total: layoutTotal(parsed.layout) } });
  revalidatePath("/admin", "layout");
  redirect(`${back}?msg=k:saved`);
}

export async function clearHallLayout(fd: FormData) {
  const m = await requireManager();
  const id = s(fd, "hall_id");
  must(await db().from("venue_halls").update({ layout: null }).eq("id", id).eq("org_id", m.orgId));
  await audit(m.orgId, m.email, "hall.layout_clear", { entity: "venue_hall", entityId: id });
  done("k:saved");
}

function back_err(path: string, msg: string): never {
  redirect(`${path}?err=${encodeURIComponent(msg)}`);
}

export async function deleteHall(fd: FormData) {
  const m = await requireManager();
  const id = s(fd, "hall_id");
  const hall = must(await db().from("venue_halls").select("id,name").eq("id", id).eq("org_id", m.orgId).maybeSingle()) as Pick<Hall, "id" | "name"> | null;
  if (!hall) redirect(PATH);
  const { count } = await db().from("screenings").select("id", { count: "exact", head: true }).eq("hall_id", id);
  if (count) done("k:hallInUse", true);
  must(await db().from("venue_halls").delete().eq("id", id));
  await audit(m.orgId, m.email, "hall.delete", { entity: "venue_hall", entityId: id, details: { name: hall.name } });
  done("k:deleted");
}
