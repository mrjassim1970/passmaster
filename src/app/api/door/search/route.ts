import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { doorStats, getDoor } from "@/lib/door";

// GET ?q=name → tickets for the desk mode (no phone or email is ever returned to door staff)
// GET without q → counters
export async function GET(req: Request) {
  const door = await getDoor();
  if (!door) return NextResponse.json({ error: "no_device" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return NextResponse.json(await doorStats(door.ev.id));
  if (q.length < 2) return NextResponse.json({ results: [] });
  const safe = q.replace(/[%_,()]/g, " ");
  const guests = (await db().from("guests").select("id, name, category").eq("event_id", door.ev.id).is("deleted_at", null).ilike("name", `%${safe}%`).limit(15)).data ?? [];
  if (!guests.length) return NextResponse.json({ results: [] });
  const tickets =
    (await db().from("tickets").select("id, guest_id, idx, plus_one_name, reference, status, seats(label)").in("guest_id", guests.map((g) => g.id)).neq("status", "cancelled").order("idx")).data ?? [];
  const results = tickets.map((t) => {
    const g = guests.find((x) => x.id === t.guest_id)!;
    return {
      ticket_id: t.id,
      name: t.idx > 1 ? (t.plus_one_name ?? `+ ${g.name}`) : g.name,
      category: g.category,
      seat: (t.seats as unknown as { label: string } | null)?.label ?? null,
      reference: t.reference,
      status: t.status,
    };
  });
  return NextResponse.json({ results });
}
