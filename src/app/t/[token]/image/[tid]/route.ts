import { db } from "@/lib/supabase";
import { clientIp, rateLimit, type EventRow } from "@/lib/server";
import { sha256hex } from "@/lib/crypto";
import { TICKET_IMAGE_COLS, type TicketForImage } from "@/lib/ticket-image";
import { ticketPngResponse } from "@/lib/ticket-files";

/** A guest's own ticket as a portrait JPEG. */
export async function GET(req: Request, ctx: RouteContext<"/t/[token]/image/[tid]">) {
  const { token, tid } = await ctx.params;
  const guest = /^[A-Za-z0-9_-]{22}$/.test(token)
    ? ((await db().from("guests").select("id,event_id").eq("link_token_hash", sha256hex(token)).is("deleted_at", null).maybeSingle()).data as { id: string; event_id: string } | null)
    : null;
  if (!guest) {
    await rateLimit(`t:${await clientIp()}`, 30, 60);
    return new Response("Not found", { status: 404 });
  }
  const ev = (await db().from("events").select("*").eq("id", guest.event_id).single()).data as EventRow;
  if (ev.status !== "active") return new Response("This event is closed.", { status: 410 });
  const t = (await db().from("tickets").select(TICKET_IMAGE_COLS).eq("id", tid).eq("guest_id", guest.id).eq("status", "active").maybeSingle()).data as unknown as TicketForImage | null;
  if (!t) return new Response("Not found", { status: 404 });
  return ticketPngResponse(ev, t, new URL(req.url).searchParams.has("download"));
}
