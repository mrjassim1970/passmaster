"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, requireEvent } from "@/lib/server";
import { isMediaKind, MEDIA_BUCKET, MEDIA_MAX_BYTES, MEDIA_TYPES, SINGLE_KINDS, type MediaKind } from "@/lib/media";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const mediaPage = (id: string) => `/admin/events/${id}/media`;

function refreshPublic(eventId: string) {
  revalidatePath(mediaPage(eventId));
  revalidatePath("/", "layout");
}

/**
 * Step 1 of an upload: check rights and the file, then hand the browser a one-time signed upload URL.
 * The file goes straight from the browser to storage, so large images never pass through our server.
 */
export async function prepareMediaUpload(input: { eventId: string; kind: string; type: string; size: number }): Promise<Result<{ path: string; token: string }>> {
  const { ev } = await requireEvent(input.eventId, true);
  if (!isMediaKind(input.kind)) return { ok: false, error: "kind" };
  const ext = MEDIA_TYPES[input.type];
  if (!ext) return { ok: false, error: "type" };
  if (!(input.size > 0 && input.size <= MEDIA_MAX_BYTES)) return { ok: false, error: "size" };
  const path = `${ev.id}/${input.kind}/${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: error?.message ?? "storage" };
  return { ok: true, path: data.path, token: data.token };
}

/** Step 2: record the uploaded file. Single-image kinds (poster, banner, logo) replace the previous one. */
export async function saveMedia(input: {
  eventId: string;
  kind: string;
  path: string;
  width?: number | null;
  height?: number | null;
  caption?: string | null;
}): Promise<Result> {
  const { m, ev } = await requireEvent(input.eventId, true);
  const kind = input.kind;
  if (!isMediaKind(kind)) return { ok: false, error: "kind" };
  // The path must be one we issued for this event and kind.
  const prefix = `${ev.id}/${kind}/`;
  const name = input.path.slice(prefix.length);
  if (!input.path.startsWith(prefix) || !/^[0-9a-f-]{36}\.(jpg|png|webp|avif)$/.test(name)) return { ok: false, error: "path" };
  const { data: found } = await db().storage.from(MEDIA_BUCKET).list(`${ev.id}/${kind}`, { search: name, limit: 1 });
  if (!found?.some((f) => f.name === name)) return { ok: false, error: "missing" };

  const dim = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n) : null);
  const old = SINGLE_KINDS.includes(kind)
    ? ((must(await db().from("event_media").select("id,path").eq("event_id", ev.id).eq("kind", kind)) ?? []) as { id: string; path: string }[])
    : [];
  const { count } = await db().from("event_media").select("id", { count: "exact", head: true }).eq("event_id", ev.id).eq("kind", kind);

  const row = must(
    await db()
      .from("event_media")
      .insert({
        org_id: m.orgId,
        event_id: ev.id,
        kind,
        path: input.path,
        width: dim(input.width),
        height: dim(input.height),
        caption: input.caption?.trim().slice(0, 120) || null,
        sort: count ?? 0,
      })
      .select("id")
      .single(),
  ) as { id: string };

  if (old.length) {
    await db().from("event_media").delete().in("id", old.map((o) => o.id));
    await db().storage.from(MEDIA_BUCKET).remove(old.map((o) => o.path));
  }
  await audit(m.orgId, m.email, "media.add", { eventId: ev.id, entity: "event_media", entityId: row.id, details: { kind, replaced: old.length } });
  refreshPublic(ev.id);
  return { ok: true };
}

async function loadItem(fd: FormData) {
  const { m, ev } = await requireEvent(String(fd.get("event_id") ?? ""), true);
  const item = must(
    await db().from("event_media").select("id,path,kind").eq("id", String(fd.get("media_id") ?? "")).eq("event_id", ev.id).maybeSingle(),
  ) as { id: string; path: string; kind: MediaKind } | null;
  return { m, ev, item };
}

export async function deleteMedia(fd: FormData) {
  const { m, ev, item } = await loadItem(fd);
  if (item) {
    must(await db().from("event_media").delete().eq("id", item.id));
    await db().storage.from(MEDIA_BUCKET).remove([item.path]);
    await audit(m.orgId, m.email, "media.remove", { eventId: ev.id, entity: "event_media", entityId: item.id, details: { kind: item.kind } });
  }
  refreshPublic(ev.id);
  redirect(`${mediaPage(ev.id)}?msg=${encodeURIComponent("k:saved")}`);
}

export async function updateMediaCaption(fd: FormData) {
  const { m, ev, item } = await loadItem(fd);
  if (item) {
    const caption = String(fd.get("caption") ?? "").trim().slice(0, 120) || null;
    must(await db().from("event_media").update({ caption }).eq("id", item.id));
    await audit(m.orgId, m.email, "media.caption", { eventId: ev.id, entity: "event_media", entityId: item.id });
  }
  refreshPublic(ev.id);
  redirect(`${mediaPage(ev.id)}?msg=${encodeURIComponent("k:saved")}`);
}
