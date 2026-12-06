"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { sha256hex } from "@/lib/crypto";
import { audit, clientIp, rateLimit } from "@/lib/server";
import { guestLinkHash } from "@/lib/tickets";

type Host = { id: string; org_id: string; event_id: string; name: string };

async function loadHost(token: string) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const h = (await db().from("hosts").select("id, org_id, event_id, name").eq("link_token_hash", sha256hex(token)).maybeSingle()).data as Host | null;
  if (!h) return null;
  const ev = (await db().from("events").select("status, hosts_can_edit").eq("id", h.event_id).single()).data as { status: string; hosts_can_edit: boolean };
  return { h, open: ev.status === "active" && ev.hosts_can_edit };
}

function back(token: string, q = ""): never {
  revalidatePath(`/h/${token}`);
  redirect(`/h/${token}${q}`);
}

export async function hostAddGuest(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  if (!(await rateLimit(`h:${await clientIp()}`, 60, 60))) back(token, "?err=tooMany");
  const r = await loadHost(token);
  if (!r) redirect("/");
  if (!r.open) back(token, "?err=editingClosed");
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const phone = String(fd.get("phone") ?? "").trim().slice(0, 30) || null;
  const qty = Math.min(20, Math.max(1, parseInt(String(fd.get("quantity") ?? "1"), 10) || 1));
  const lang = fd.get("language") === "ar" ? "ar" : "en";
  if (!name) back(token);
  const id = crypto.randomUUID();
  const { data, error } = await db().rpc("pm_host_add_guest", {
    p_host: r.h.id,
    p_guest_id: id,
    p_name: name,
    p_phone: phone,
    p_qty: qty,
    p_lang: lang,
    p_link_hash: guestLinkHash(id, 1),
  });
  if (error) throw new Error(error.message);
  if (data === "over_quota") back(token, "?err=overQuota");
  await audit(r.h.org_id, `host:${r.h.name}`, "host.add_guest", { eventId: r.h.event_id, entity: "guest", entityId: id, details: { name, quantity: qty } });
  back(token, "?msg=saved");
}

export async function hostRemoveGuest(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const r = await loadHost(token);
  if (!r) redirect("/");
  if (!r.open) back(token, "?err=editingClosed");
  const gid = String(fd.get("guest_id") ?? "");
  const g = (await db().from("guests").select("id, name, source").eq("id", gid).eq("host_id", r.h.id).is("deleted_at", null).maybeSingle()).data as { id: string; name: string; source: string } | null;
  if (!g) back(token);
  // ticket batches are managed by the organizer
  if (g.source === "batch") back(token, "?err=cannotRemove");
  const used = await db().from("tickets").select("id", { count: "exact", head: true }).eq("guest_id", g.id).eq("status", "checked_in");
  if ((used.count ?? 0) > 0) back(token, "?err=cannotRemove");
  await db().from("tickets").update({ status: "cancelled", seat_id: null }).eq("guest_id", g.id).eq("status", "active");
  await db().from("guests").update({ deleted_at: new Date().toISOString(), link_token_hash: null }).eq("id", g.id);
  await audit(r.h.org_id, `host:${r.h.name}`, "host.remove_guest", { eventId: r.h.event_id, entity: "guest", entityId: g.id, details: { name: g.name } });
  back(token, "?msg=saved");
}
