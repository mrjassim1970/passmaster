import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { getDoor } from "@/lib/door";
import { parseQr, verifyQr } from "@/lib/crypto";
import { rateLimit } from "@/lib/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST {scan_id, qr?, reference?, ticket_id?, reason?, local_time}
 * Decision order (spec 8.1): format → signature → event → admission window → atomic check-in.
 */
export async function POST(req: Request) {
  const door = await getDoor();
  if (!door) return NextResponse.json({ result: "no_device" }, { status: 401 });
  const { device, ev } = door;
  if (!(await rateLimit(`scan:${device.id}`, 20, 2))) return NextResponse.json({ result: "slow_down" }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
  const scanId = UUID.test(body.scan_id ?? "") ? body.scan_id! : crypto.randomUUID();
  const localTime = body.local_time && !isNaN(Date.parse(body.local_time)) ? body.local_time : null;

  const logReject = async (result: string, extra: Record<string, unknown> = {}) => {
    await db().from("scans").insert({
      id: scanId, org_id: ev.org_id, event_id: ev.id, device_id: device.id, gate_id: device.gate_id,
      user_id: device.user_id, result, source: "online", local_time: localTime,
    });
    return NextResponse.json({ result, ...extra });
  };

  let ticketId: string;
  let version: number;
  let source: "online" | "manual" | "reference" = "online";
  let reason: string | null = null;

  if (body.qr) {
    const p = parseQr(body.qr);
    if (!p) return logReject("not_ticket");
    if (p.eventShortId !== Number(ev.short_id)) {
      const other = (await db().from("events").select("name, signing_public_key").eq("short_id", p.eventShortId).eq("org_id", ev.org_id).maybeSingle()).data;
      if (!other || !verifyQr(p, other.signing_public_key)) return logReject("invalid");
      return logReject("wrong_event", { event_name: other.name });
    }
    if (!verifyQr(p, ev.signing_public_key)) return logReject("invalid");
    ticketId = p.ticketId;
    version = p.version;
  } else if (body.reference || body.ticket_id) {
    // typed reference, or manual admit from name search (ID checked, reason required)
    const q = db().from("tickets").select("id, token_version").eq("event_id", ev.id);
    const tk = (
      body.ticket_id && UUID.test(body.ticket_id)
        ? await q.eq("id", body.ticket_id).maybeSingle()
        : await q.eq("reference", String(body.reference).trim().toUpperCase()).maybeSingle()
    ).data;
    if (!tk) return logReject("invalid");
    ticketId = tk.id;
    version = tk.token_version;
    source = body.ticket_id ? "manual" : "reference";
    reason = (body.reason ?? "").slice(0, 200) || null;
    if (source === "manual" && !reason) return NextResponse.json({ result: "reason_required" }, { status: 400 });
  } else {
    return logReject("not_ticket");
  }

  // admission window of the ticket's screening
  const tk = (await db().from("tickets").select("screening_id, screenings(doors_open, doors_close)").eq("id", ticketId).eq("event_id", ev.id).maybeSingle()).data as unknown as {
    screenings: { doors_open: string | null; doors_close: string | null } | null;
  } | null;
  const now = Date.now();
  const w = tk?.screenings;
  if (w && ((w.doors_open && now < Date.parse(w.doors_open)) || (w.doors_close && now > Date.parse(w.doors_close)))) {
    return logReject("doors_closed", { doors_open: w.doors_open, doors_close: w.doors_close });
  }

  const { data, error } = await db().rpc("pm_check_in", {
    p_scan_id: scanId,
    p_ticket: ticketId,
    p_event: ev.id,
    p_ver: version,
    p_gate: device.gate_id,
    p_device: device.id,
    p_user: device.user_id,
    p_source: source,
    p_reason: reason,
    p_local: localTime,
  });
  if (error) return NextResponse.json({ result: "error", message: error.message }, { status: 500 });
  return NextResponse.json(data);
}
