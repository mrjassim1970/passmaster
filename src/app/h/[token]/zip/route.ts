import { db } from "@/lib/supabase";
import { clientIp, rateLimit, type EventRow } from "@/lib/server";
import { sha256hex } from "@/lib/crypto";
import { TICKET_IMAGE_COLS, type TicketForImage } from "@/lib/ticket-image";
import { bySerial, ticketsZipResponse } from "@/lib/ticket-files";

export const maxDuration = 300;

/** All of a sponsor's unused tickets as portrait JPEGs in one ZIP, ready to forward. */
export async function GET(_req: Request, ctx: RouteContext<"/h/[token]/zip">) {
  const { token } = await ctx.params;
  const host = /^[A-Za-z0-9_-]{22}$/.test(token)
    ? ((await db().from("hosts").select("id,event_id,name").eq("link_token_hash", sha256hex(token)).maybeSingle()).data as { id: string; event_id: string; name: string } | null)
    : null;
  if (!host) {
    await rateLimit(`h:${await clientIp()}`, 30, 60);
    return new Response("Not found", { status: 404 });
  }
  if (!(await rateLimit(`hz:${host.id}`, 10, 600))) return new Response("Too many downloads. Try again in a few minutes.", { status: 429 });
  const ev = (await db().from("events").select("*").eq("id", host.event_id).single()).data as EventRow;
  if (ev.status !== "active") return new Response("This event is closed.", { status: 410 });
  const guests = ((await db().from("guests").select("id").eq("host_id", host.id).is("deleted_at", null)).data ?? []) as { id: string }[];
  const tickets = guests.length
    ? (((await db().from("tickets").select(TICKET_IMAGE_COLS).in("guest_id", guests.map((g) => g.id)).eq("status", "active")).data ?? []) as unknown as TicketForImage[])
    : [];
  if (!tickets.length) return new Response("No tickets yet.", { status: 404 });
  return ticketsZipResponse(ev, tickets.sort(bySerial), `${ev.code} ${host.name}`);
}
