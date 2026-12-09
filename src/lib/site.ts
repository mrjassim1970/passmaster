import "server-only";
import { cache } from "react";
import { db } from "@/lib/supabase";
import { EMPTY_MEDIA, groupMedia, type EventMedia, type MediaItem } from "@/lib/media";

export type PublicEvent = {
  id: string;
  name: string;
  type: string; // concert, play, movie, other
  movie_title: string | null;
  venue: string | null;
  address: string | null;
  map_url: string | null;
  starts_at: string | null;
  time_zone: string;
  notes: string | null;
  notes_ar: string | null;
  doors_open: string | null;
  media: EventMedia;
};

const COLS = "id,name,type,movie_title,venue,address,map_url,starts_at,time_zone,notes,notes_ar";

/** Active events that have not finished yet (kept on show until 12 hours after the start). Public fields only. */
export const upcomingEvents = cache(async function upcomingEvents(limit = 6): Promise<PublicEvent[]> {
  // The public site must render even if the database is unreachable.
  try {
    return await loadUpcoming(limit);
  } catch (e) {
    console.error("[site] upcomingEvents failed", e instanceof Error ? e.message : e);
    return [];
  }
});

async function loadUpcoming(limit: number): Promise<PublicEvent[]> {
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  const { data } = await db()
    .from("events")
    .select(COLS)
    .eq("status", "active")
    .gte("starts_at", since)
    .order("starts_at", { ascending: true })
    .limit(limit);
  const events = (data ?? []) as Omit<PublicEvent, "doors_open" | "media">[];
  if (!events.length) return [];
  const { data: sc } = await db()
    .from("screenings")
    .select("event_id,doors_open")
    .in("event_id", events.map((e) => e.id))
    .not("doors_open", "is", null)
    .order("doors_open", { ascending: true });
  const doors = new Map<string, string>();
  for (const s of (sc ?? []) as { event_id: string; doors_open: string }[]) if (!doors.has(s.event_id)) doors.set(s.event_id, s.doors_open);
  const { data: md } = await db()
    .from("event_media")
    .select("id,event_id,kind,path,width,height,caption,sort")
    .in("event_id", events.map((e) => e.id));
  const byEvent = new Map<string, MediaItem[]>();
  for (const m of (md ?? []) as (MediaItem & { event_id: string })[]) byEvent.set(m.event_id, [...(byEvent.get(m.event_id) ?? []), m]);
  return events.map((e) => ({
    ...e,
    doors_open: doors.get(e.id) ?? null,
    media: byEvent.has(e.id) ? groupMedia(byEvent.get(e.id)!) : EMPTY_MEDIA,
  }));
}

export async function nextEvent(): Promise<PublicEvent | null> {
  return (await upcomingEvents(1))[0] ?? null;
}

/** Only allow http(s) map links from the admin-entered field. */
export function safeUrl(u: string | null): string | null {
  if (!u) return null;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : null;
  } catch {
    return null;
  }
}

/** All images of one event, grouped by kind. Never throws (pages must render without images). */
export async function eventMedia(eventId: string): Promise<EventMedia> {
  try {
    const { data } = await db().from("event_media").select("id,kind,path,width,height,caption,sort").eq("event_id", eventId);
    return groupMedia((data ?? []) as MediaItem[]);
  } catch {
    return EMPTY_MEDIA;
  }
}
