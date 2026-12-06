"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, requireEvent } from "@/lib/server";
import { createBatch, type Batch } from "@/lib/batches";

const page = (id: string) => `/admin/events/${id}/batches`;
const go = (id: string, q: string): never => {
  revalidatePath(page(id));
  redirect(`${page(id)}?${q}`);
};

export async function generateBatch(fd: FormData) {
  const { m, ev } = await requireEvent(String(fd.get("event_id") ?? ""), true);
  if (ev.status !== "active") go(ev.id, `err=${encodeURIComponent("This event is closed.")}`);
  const to = fd.get("to_type") === "guest" ? "guest" : "sponsor";
  const r = await createBatch({
    ev,
    actor: m.email,
    screeningId: String(fd.get("screening_id") ?? ""),
    hostId: to === "sponsor" ? String(fd.get("host_id") ?? "") || null : null,
    guestName: to === "guest" ? String(fd.get("guest_name") ?? "").trim().slice(0, 120) || null : null,
    from: parseInt(String(fd.get("from") ?? ""), 10),
    to: parseInt(String(fd.get("to") ?? ""), 10),
    seatSpec: String(fd.get("seats") ?? "").slice(0, 2000),
  });
  if (!r.ok) {
    // keep what was typed so it can be fixed
    const keep = new URLSearchParams({ err: r.error });
    for (const k of ["to_type", "host_id", "guest_name", "from", "to", "seats", "screening_id"]) {
      const v = String(fd.get(k) ?? "");
      if (v) keep.set(k, v);
    }
    go(ev.id, keep.toString());
  }
  if (r.ok) {
    await audit(m.orgId, m.email, "batch.create", { eventId: ev.id, entity: "ticket_batch", entityId: r.batchId, details: { count: r.count } });
    go(ev.id, `msg=${encodeURIComponent(`Created ${r.count} tickets.`)}#b-${r.batchId}`);
  }
}

export async function cancelBatch(fd: FormData) {
  const { m, ev } = await requireEvent(String(fd.get("event_id") ?? ""), true);
  const b = must(await db().from("ticket_batches").select("*").eq("id", String(fd.get("batch_id") ?? "")).eq("event_id", ev.id).maybeSingle()) as Batch | null;
  if (!b || b.cancelled_at) go(ev.id, "");
  const batch = b as Batch;
  await db().from("tickets").update({ status: "cancelled", seat_id: null }).eq("batch_id", batch.id).eq("status", "active");
  const left = await db().from("tickets").select("id", { count: "exact", head: true }).eq("batch_id", batch.id).eq("status", "checked_in");
  if (!left.count) await db().from("guests").update({ deleted_at: new Date().toISOString(), link_token_hash: null }).eq("id", batch.guest_id);
  await db().from("ticket_batches").update({ cancelled_at: new Date().toISOString() }).eq("id", batch.id);
  await audit(m.orgId, m.email, "batch.cancel", { eventId: ev.id, entity: "ticket_batch", entityId: batch.id, details: { label: batch.label } });
  go(ev.id, `msg=${encodeURIComponent("k:saved")}`);
}
