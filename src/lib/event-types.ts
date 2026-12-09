import { t, type Key, type Lang } from "./i18n";

// What an event is, and what kind of place a venue is. The event form uses SUITS to list the fitting venues first.

export const EVENT_TYPES = ["concert", "play", "movie", "other"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const VENUE_TYPES = ["cinema", "theatre", "concert_hall", "arena", "cultural_centre", "outdoor"] as const;
export type VenueType = (typeof VENUE_TYPES)[number];

export const SUITS: Record<EventType, VenueType[]> = {
  movie: ["cinema"],
  play: ["theatre", "cultural_centre"],
  concert: ["concert_hall", "arena", "cultural_centre", "outdoor"],
  other: [...VENUE_TYPES],
};

export const eventTypeKey = (t: string): Key => `et_${(EVENT_TYPES as readonly string[]).includes(t) ? t : "other"}` as Key;
export const venueTypeKey = (t: string): Key => `vt_${(VENUE_TYPES as readonly string[]).includes(t) ? t : "cinema"}` as Key;

/** The words the EventWhere drop-downs need, in the admin's language. */
export const whereLabels = (lang: Lang) => ({
  eventType: t(lang, "eventType"),
  types: Object.fromEntries(EVENT_TYPES.map((x) => [x, t(lang, eventTypeKey(x))])) as Record<EventType, string>,
  venue: t(lang, "cinema"),
  pickVenue: t(lang, "pickVenue"),
  suited: t(lang, "suitedVenues"),
  other: t(lang, "otherVenues"),
  hall: t(lang, "hall"),
  pickHall: t(lang, "pickHall"),
  movieTitle: t(lang, "movieTitle"),
  seatLayout: t(lang, "seatLayout"),
});

export const asEventType =(v: string): EventType => ((EVENT_TYPES as readonly string[]).includes(v) ? (v as EventType) : "other");
export const asVenueType = (v: string): VenueType => ((VENUE_TYPES as readonly string[]).includes(v) ? (v as VenueType) : "cinema");
