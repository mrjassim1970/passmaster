import "server-only";
import { cookies } from "next/headers";
import { db } from "./supabase";
import { sha256hex } from "./crypto";
import type { EventRow } from "./server";

export type Device = { id: string; org_id: string; event_id: string; gate_id: string; staff_name: string; user_id: string | null };
export type DoorCtx = { device: Device; ev: EventRow; gateName: string };

/** Resolves the door device from its cookie. Null if missing, revoked, or the event is closed. */
export async function getDoor(): Promise<DoorCtx | null> {
  const token = (await cookies()).get("pm_dev")?.value;
  if (!token) return null;
  const { data: device } = await db()
    .from("devices")
    .select("id, org_id, event_id, gate_id, staff_name, user_id, revoked_at, gates(name)")
    .eq("token_hash", sha256hex(token))
    .maybeSingle();
  if (!device || device.revoked_at) return null;
  const { data: ev } = await db().from("events").select("*").eq("id", device.event_id).single();
  if (!ev || ev.status !== "active") return null;
  // throttle last-seen writes to once a minute
  await db()
    .from("devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id)
    .or(`last_seen_at.is.null,last_seen_at.lt.${new Date(Date.now() - 60000).toISOString()}`);
  const gate = device.gates as unknown as { name: string } | null;
  return { device: device as Device, ev: ev as EventRow, gateName: gate?.name ?? "" };
}

export async function doorStats(eventId: string) {
  const [all, inside] = await Promise.all([
    db().from("tickets").select("id", { count: "exact", head: true }).eq("event_id", eventId).neq("status", "cancelled"),
    db().from("tickets").select("id", { count: "exact", head: true }).eq("event_id", eventId).eq("status", "checked_in"),
  ]);
  return { expected: all.count ?? 0, admitted: inside.count ?? 0 };
}
