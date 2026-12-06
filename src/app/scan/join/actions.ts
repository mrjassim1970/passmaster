"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { randomToken, sha256hex } from "@/lib/crypto";
import { audit, clientIp, rateLimit } from "@/lib/server";

export async function joinGate(fd: FormData) {
  const pin = String(fd.get("pin") ?? "").replace(/\D/g, "");
  const name = String(fd.get("name") ?? "").trim().slice(0, 40);
  if (!(await rateLimit(`join:${await clientIp()}`, 10, 300))) redirect("/scan/join?err=tooMany");
  if (pin.length !== 6 || !name) redirect(`/scan/join?err=badPin`);
  const gate = (
    await db().from("gates").select("id, org_id, event_id, name, join_code_expires_at, events(status)").eq("join_code_hash", sha256hex(`pin:${pin}`)).maybeSingle()
  ).data as unknown as { id: string; org_id: string; event_id: string; name: string; join_code_expires_at: string; events: { status: string } } | null;
  if (!gate || Date.parse(gate.join_code_expires_at) < Date.now() || gate.events.status !== "active") redirect(`/scan/join?err=badPin`);
  const token = randomToken();
  const { data: dev } = await db()
    .from("devices")
    .insert({ org_id: gate.org_id, event_id: gate.event_id, gate_id: gate.id, staff_name: name, token_hash: sha256hex(token) })
    .select("id")
    .single();
  (await cookies()).set("pm_dev", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 72 });
  await audit(gate.org_id, `door:${name}`, "device.join", { eventId: gate.event_id, entity: "device", entityId: dev?.id, details: { gate: gate.name } });
  redirect("/scan");
}

export async function leaveGate() {
  (await cookies()).delete("pm_dev");
  redirect("/scan/join");
}
