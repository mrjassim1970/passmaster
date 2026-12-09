import "server-only";
import { db, must } from "./supabase";
import { can, type Member } from "./server";
import { parseLayout, type Layout } from "./layout";
import type { VenueType } from "./event-types";

// Venues (cinemas, theatres, concert halls, arenas …) and their halls: set up once in Admin → Venues,
// picked from drop-down lists everywhere else.

export type Venue = { id: string; name: string; address: string | null; map_url: string | null; type: VenueType };
export type Hall = { id: string; venue_id: string; name: string; capacity: number | null; seating_mode: "seated" | "free"; sort: number; layout: Layout | null };

export const canManageVenues = (m: Member) => can(m, "venues");

export async function listVenues(orgId: string): Promise<Venue[]> {
  return must(await db().from("venues").select("id,name,address,map_url,type").eq("org_id", orgId).order("name")) as Venue[];
}

export async function listHalls(orgId: string, venueId?: string | null): Promise<Hall[]> {
  if (venueId === null) return [];
  let q = db().from("venue_halls").select("id,venue_id,name,capacity,seating_mode,sort,layout").eq("org_id", orgId);
  if (venueId) q = q.eq("venue_id", venueId);
  return (must(await q.order("sort").order("name")) as (Hall & { layout: unknown })[]).map((h) => ({ ...h, layout: cleanLayout(h.layout) }));
}

/** A stored layout, checked; null when there is none or it is unreadable. */
export function cleanLayout(raw: unknown): Layout | null {
  if (!raw) return null;
  const r = parseLayout(raw);
  return "layout" in r ? r.layout : null;
}

export async function getHall(orgId: string, id: string): Promise<(Hall & { venue_name: string }) | null> {
  const h = (await db().from("venue_halls").select("id,venue_id,name,capacity,seating_mode,sort,layout,venues(name)").eq("id", id).eq("org_id", orgId).maybeSingle()).data as
    | (Hall & { layout: unknown; venues: { name: string } | null })
    | null;
  return h ? { ...h, layout: cleanLayout(h.layout), venue_name: h.venues?.name ?? "" } : null;
}
