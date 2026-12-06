import "server-only";
import { db, must } from "./supabase";
import type { Member } from "./server";

// Cinemas and their halls: set up once in Admin → Cinemas, picked from drop-down lists everywhere else.

export type Venue = { id: string; name: string; address: string | null; map_url: string | null };
export type Hall = { id: string; venue_id: string; name: string; capacity: number | null; seating_mode: "seated" | "free"; sort: number };

export const canManageVenues = (m: Member) => m.role === "org_admin" || (m.role === "event_manager" && m.eventIds === null);

export async function listVenues(orgId: string): Promise<Venue[]> {
  return must(await db().from("venues").select("id,name,address,map_url").eq("org_id", orgId).order("name")) as Venue[];
}

export async function listHalls(orgId: string, venueId?: string | null): Promise<Hall[]> {
  if (venueId === null) return [];
  let q = db().from("venue_halls").select("id,venue_id,name,capacity,seating_mode,sort").eq("org_id", orgId);
  if (venueId) q = q.eq("venue_id", venueId);
  return must(await q.order("sort").order("name")) as Hall[];
}
