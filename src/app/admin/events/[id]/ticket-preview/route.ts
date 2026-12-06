import { db } from "@/lib/supabase";
import { requireEvent } from "@/lib/server";
import { loadTicketAssets, ticketImage, type TicketForImage } from "@/lib/ticket-image";

/** A sample ticket in the fixed template, using this event's current poster, logo and sponsor logos. Its QR is stamped SAMPLE. */
export async function GET(_req: Request, ctx: RouteContext<"/admin/events/[id]/ticket-preview">) {
  const { id } = await ctx.params;
  const { ev } = await requireEvent(id);
  const sc = (await db().from("screenings").select("name,starts_at,seating_mode").eq("event_id", ev.id).order("sort").order("created_at").limit(1)).data?.[0] as
    | { name: string; starts_at: string | null; seating_mode: string }
    | undefined;
  const sample: TicketForImage = {
    id: "00000000-0000-0000-0000-000000000000",
    token_version: 0,
    reference: `${ev.code}-SAMPLE`,
    serial: 7,
    status: "active",
    seats: sc?.seating_mode === "seated" ? { row: "G", number: 7, label: "G7" } : null,
    screenings: sc ?? { name: "Hall 1", starts_at: null, seating_mode: "free" },
  };
  const img = await ticketImage(ev, sample, await loadTicketAssets(ev.id), { sample: true });
  return new Response(await img.arrayBuffer(), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}
