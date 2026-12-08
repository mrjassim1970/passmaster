import "server-only";
import { cache } from "react";
import { db } from "@/lib/supabase";
import { mediaUrl } from "@/lib/media";
import type { Lang } from "@/lib/i18n";

/** A past event on the website, edited on Admin → Website. */
export type PastEventRow = {
  id: string;
  sort: number;
  title: string;
  when_en: string | null;
  when_ar: string | null;
  venue_en: string | null;
  venue_ar: string | null;
  partner_en: string | null;
  partner_ar: string | null;
  text_en: string | null;
  text_ar: string | null;
  poster: string | null;
  photos: { path: string }[];
};

/** The same, in one language, with image URLs ready to show. */
export type PastEvent = { id: string; film: string; when: string | null; venue: string | null; partner: string | null; text: string | null; poster: string | null; photos: string[] };

export const PAST_COLS = "id,sort,title,when_en,when_ar,venue_en,venue_ar,partner_en,partner_ar,text_en,text_ar,poster,photos";

/** Built-in images live on the site ("/history/…"); uploaded ones are in the event-media bucket. */
export const pastImageUrl = (path: string) => (path.startsWith("/") ? path : mediaUrl(path));

export const loadPastRows = cache(async function loadPastRows(orgId?: string): Promise<PastEventRow[]> {
  try {
    let q = db().from("past_events").select(PAST_COLS);
    if (orgId) q = q.eq("org_id", orgId);
    const { data, error } = await q.order("sort").order("title");
    if (error) throw new Error(error.message);
    return (data ?? []) as PastEventRow[];
  } catch (e) {
    // the public site must still render if this fails
    console.error("[site] past events failed", e instanceof Error ? e.message : e);
    return [];
  }
});

export async function pastEvents(lang: Lang): Promise<PastEvent[]> {
  const pick = (en: string | null, ar: string | null) => (lang === "ar" ? ar || en : en || ar) || null;
  return (await loadPastRows()).map((r) => ({
    id: r.id,
    film: r.title,
    when: pick(r.when_en, r.when_ar),
    venue: pick(r.venue_en, r.venue_ar),
    partner: pick(r.partner_en, r.partner_ar),
    text: pick(r.text_en, r.text_ar),
    poster: r.poster ? pastImageUrl(r.poster) : null,
    photos: (r.photos ?? []).map((p) => pastImageUrl(p.path)),
  }));
}
