"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, can, requireMember } from "@/lib/server";
import { MEDIA_BUCKET, MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/lib/media";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Row = { id: string; poster: string | null; photos: { path: string }[] };
const KINDS = ["poster", "photo"] as const;
const MAX_PHOTOS = 12;

const str = (fd: FormData, k: string, max = 600) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const uploaded = (path: string | null | undefined): path is string => !!path && !path.startsWith("/");

async function requireWebsite() {
  const m = await requireMember();
  if (!can(m, "website")) redirect("/admin");
  return m;
}

async function loadRow(orgId: string, id: string): Promise<Row | null> {
  return must(await db().from("past_events").select("id,poster,photos").eq("id", id).eq("org_id", orgId).maybeSingle()) as Row | null;
}

function done(msg = "k:saved"): never {
  revalidatePath("/", "layout");
  redirect(`/admin/website?msg=${encodeURIComponent(msg)}#past`);
}

export async function addPast(fd: FormData) {
  const m = await requireWebsite();
  const title = str(fd, "title", 160);
  if (!title) done();
  const { data: last } = await db().from("past_events").select("sort").eq("org_id", m.orgId).order("sort", { ascending: false }).limit(1).maybeSingle();
  const row = must(
    await db()
      .from("past_events")
      .insert({ org_id: m.orgId, title, sort: ((last as { sort: number } | null)?.sort ?? -1) + 1 })
      .select("id")
      .single(),
  ) as { id: string };
  await audit(m.orgId, m.email, "past.add", { entity: "past_events", entityId: row.id });
  done();
}

export async function savePast(fd: FormData) {
  const m = await requireWebsite();
  const id = String(fd.get("id") ?? "");
  if (!(await loadRow(m.orgId, id))) done();
  const sort = Math.max(0, Math.min(999, Math.round(Number(fd.get("sort")) || 0)));
  must(
    await db()
      .from("past_events")
      .update({
        title: str(fd, "title", 160) ?? "—",
        sort,
        when_en: str(fd, "when_en", 120),
        when_ar: str(fd, "when_ar", 120),
        venue_en: str(fd, "venue_en", 160),
        venue_ar: str(fd, "venue_ar", 160),
        partner_en: str(fd, "partner_en", 200),
        partner_ar: str(fd, "partner_ar", 200),
        text_en: str(fd, "text_en", 1500),
        text_ar: str(fd, "text_ar", 1500),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id),
  );
  await audit(m.orgId, m.email, "past.update", { entity: "past_events", entityId: id });
  done();
}

export async function deletePast(fd: FormData) {
  const m = await requireWebsite();
  const row = await loadRow(m.orgId, String(fd.get("id") ?? ""));
  if (row) {
    must(await db().from("past_events").delete().eq("id", row.id));
    const files = [row.poster, ...(row.photos ?? []).map((p) => p.path)].filter(uploaded);
    if (files.length) await db().storage.from(MEDIA_BUCKET).remove(files);
    await audit(m.orgId, m.email, "past.delete", { entity: "past_events", entityId: row.id });
  }
  done();
}

/** Removes the poster (kind=poster) or one photo (kind=photo, path=…). */
export async function removePastImage(fd: FormData) {
  const m = await requireWebsite();
  const row = await loadRow(m.orgId, String(fd.get("id") ?? ""));
  const path = String(fd.get("path") ?? "");
  if (row) {
    if (fd.get("kind") === "poster" && row.poster) {
      must(await db().from("past_events").update({ poster: null, updated_at: new Date().toISOString() }).eq("id", row.id));
      if (uploaded(row.poster)) await db().storage.from(MEDIA_BUCKET).remove([row.poster]);
    } else if (row.photos?.some((p) => p.path === path)) {
      must(await db().from("past_events").update({ photos: row.photos.filter((p) => p.path !== path), updated_at: new Date().toISOString() }).eq("id", row.id));
      if (uploaded(path)) await db().storage.from(MEDIA_BUCKET).remove([path]);
    }
    await audit(m.orgId, m.email, "past.image.remove", { entity: "past_events", entityId: row.id });
  }
  done();
}

/** Upload step 1: a one-time signed URL so the file goes straight from the browser to storage. */
export async function preparePastUpload(input: { pastId: string; kind: string; type: string; size: number }): Promise<Result<{ path: string; token: string }>> {
  const m = await requireWebsite();
  if (!(await loadRow(m.orgId, input.pastId))) return { ok: false, error: "missing" };
  if (!(KINDS as readonly string[]).includes(input.kind)) return { ok: false, error: "kind" };
  const ext = MEDIA_TYPES[input.type];
  if (!ext) return { ok: false, error: "type" };
  if (!(input.size > 0 && input.size <= MEDIA_MAX_BYTES)) return { ok: false, error: "size" };
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(`past/${input.pastId}/${input.kind}/${randomUUID()}.${ext}`);
  if (error || !data) return { ok: false, error: error?.message ?? "storage" };
  return { ok: true, path: data.path, token: data.token };
}

/** Upload step 2: record the file. A new poster replaces the old one; photos are added. */
export async function savePastImage(input: { pastId: string; kind: string; path: string }): Promise<Result> {
  const m = await requireWebsite();
  const row = await loadRow(m.orgId, input.pastId);
  if (!row) return { ok: false, error: "missing" };
  const prefix = `past/${row.id}/${input.kind}/`;
  const name = input.path.slice(prefix.length);
  if (!(KINDS as readonly string[]).includes(input.kind) || !input.path.startsWith(prefix) || !/^[0-9a-f-]{36}\.(jpg|png|webp|avif)$/.test(name)) return { ok: false, error: "path" };
  const { data: found } = await db().storage.from(MEDIA_BUCKET).list(prefix.slice(0, -1), { search: name, limit: 1 });
  if (!found?.some((f) => f.name === name)) return { ok: false, error: "missing" };

  if (input.kind === "poster") {
    must(await db().from("past_events").update({ poster: input.path, updated_at: new Date().toISOString() }).eq("id", row.id));
    if (uploaded(row.poster)) await db().storage.from(MEDIA_BUCKET).remove([row.poster]);
  } else {
    if ((row.photos ?? []).length >= MAX_PHOTOS) {
      await db().storage.from(MEDIA_BUCKET).remove([input.path]);
      return { ok: false, error: `max ${MAX_PHOTOS}` };
    }
    must(await db().from("past_events").update({ photos: [...(row.photos ?? []), { path: input.path }], updated_at: new Date().toISOString() }).eq("id", row.id));
  }
  await audit(m.orgId, m.email, "past.image.add", { entity: "past_events", entityId: row.id, details: { kind: input.kind } });
  revalidatePath("/", "layout");
  return { ok: true };
}
