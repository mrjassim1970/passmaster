import { db } from "@/lib/supabase";
import { requireEvent } from "@/lib/server";
import { TICKET_IMAGE_COLS, type TicketForImage } from "@/lib/ticket-image";
import { bySerial, ticketsZipResponse } from "@/lib/ticket-files";

export const maxDuration = 300;

export async function GET(_req: Request, ctx: RouteContext<"/admin/events/[id]/batches/[bid]/zip">) {
  const { id, bid } = await ctx.params;
  const { ev } = await requireEvent(id);
  const b = (await db().from("ticket_batches").select("id,label").eq("id", bid).eq("event_id", ev.id).maybeSingle()).data as { id: string; label: string } | null;
  if (!b) return new Response("Not found", { status: 404 });
  const tickets = ((await db().from("tickets").select(TICKET_IMAGE_COLS).eq("batch_id", b.id).in("status", ["active", "checked_in"])).data ?? []) as unknown as TicketForImage[];
  return ticketsZipResponse(ev, tickets.sort(bySerial), `${ev.code} ${b.label}`);
}
