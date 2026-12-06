// Shared (server + client) helpers for event images.

export const MEDIA_BUCKET = "event-media";
export const MEDIA_KINDS = ["poster", "banner", "logo", "venue", "sponsor", "gallery"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
/** Kinds that hold one image per event; uploading again replaces it. */
export const SINGLE_KINDS: readonly MediaKind[] = ["poster", "banner", "logo", "venue"];
export const MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;

export type MediaItem = { id: string; kind: MediaKind; path: string; width: number | null; height: number | null; caption: string | null; sort: number };

export const isMediaKind = (v: unknown): v is MediaKind => typeof v === "string" && (MEDIA_KINDS as readonly string[]).includes(v);

/** Public URL of an object in the event-media bucket. */
export function mediaUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${MEDIA_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export type EventMedia = {
  poster: MediaItem | null;
  banner: MediaItem | null;
  logo: MediaItem | null;
  /** the host cinema's logo, e.g. Grand Cinemas */
  venue: MediaItem | null;
  sponsors: MediaItem[];
  gallery: MediaItem[];
};

export function groupMedia(items: MediaItem[]): EventMedia {
  const sorted = [...items].sort((a, b) => a.sort - b.sort);
  return {
    poster: sorted.find((m) => m.kind === "poster") ?? null,
    banner: sorted.find((m) => m.kind === "banner") ?? null,
    logo: sorted.find((m) => m.kind === "logo") ?? null,
    venue: sorted.find((m) => m.kind === "venue") ?? null,
    sponsors: sorted.filter((m) => m.kind === "sponsor"),
    gallery: sorted.filter((m) => m.kind === "gallery"),
  };
}

export const EMPTY_MEDIA: EventMedia = { poster: null, banner: null, logo: null, venue: null, sponsors: [], gallery: [] };
