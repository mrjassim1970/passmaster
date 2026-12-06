import { db } from "@/lib/supabase";
import { requireEvent } from "@/lib/server";
import { TICKET_IMAGE_COLS, type TicketForImage } from "@/lib/ticket-image";
import { ticketPngResponse } from "@/lib/ticket-files";

export async function GET(req: Request, ctx: RouteContext<"/admin/events/[id]/ticket-image/[tid]">) {
  const { id, tid } = await ctx.params;
  const { ev } = await requireEvent(id);
  const t = (await db().from("tickets").select(TICKET_IMAGE_COLS).eq("id", tid).eq("event_id", ev.id).maybeSingle()).data as unknown as TicketForImage | null;
  if (!t) return new Response("Not found", { status: 404 });
  return ticketPngResponse(ev, t, new URL(req.url).searchParams.has("download"));
}
