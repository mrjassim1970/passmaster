"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, requireMember } from "@/lib/server";
import { canManageVenues, type Hall, type Venue } from "@/lib/venues";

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
  const row = { name: s(fd, "name").slice(0, 120), address: opt(fd, "address"), map_url: opt(fd, "map_url") };
  if (!row.name) done("k:venueName", true);
  const { error } = id
    ? await db().from("venues").update(row).eq("id", id).eq("org_id", m.orgId)
    : await db().from("venues").insert({ ...row, org_id: m.orgId });
  if (error) done(error.code === "23505" ? "k:venueTaken" : error.message, true);
  // keep the events that use this cinema in step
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
  const row = {
    name: s(fd, "name").slice(0, 60),
    capacity: capacity(fd),
    seating_mode: s(fd, "seating_mode") === "seated" ? "seated" : "free",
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
