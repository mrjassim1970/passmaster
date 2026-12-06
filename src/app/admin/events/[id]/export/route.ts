import { db, must } from "@/lib/supabase";
import { audit, requireEvent } from "@/lib/server";
import { fmt } from "@/lib/time";
import { guestLinkUrl } from "@/lib/tickets";

// CSV of every ticket: guest, host, seat, status, check-in time and the guest link.
export async function GET(_req: Request, ctx: RouteContext<"/admin/events/[id]/export">) {
  const { id } = await ctx.params;
  const { m, ev } = await requireEvent(id);
  const rows = must(
    await db()
      .from("tickets")
      .select("reference, idx, plus_one_name, status, checked_in_at, seats(label), screenings(name), guests(id, name, phone, company, category, link_version, hosts(name))")
      .eq("event_id", ev.id)
      .order("created_at")
      .limit(10000),
  ) as unknown as {
    reference: string; idx: number; plus_one_name: string | null; status: string; checked_in_at: string | null;
    seats: { label: string } | null; screenings: { name: string } | null;
    guests: { id: string; name: string; phone: string | null; company: string | null; category: string; link_version: number; hosts: { name: string } | null };
  }[];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["reference", "guest", "plus_one", "phone", "company", "category", "sponsor", "hall", "seat", "status", "checked_in_at", "guest_link"];
  const lines = rows.map((r) =>
    [
      r.reference,
      r.guests.name,
      r.idx > 1 ? (r.plus_one_name ?? `Guest of ${r.guests.name}`) : "",
      r.guests.phone,
      r.guests.company,
      r.guests.category,
      r.guests.hosts?.name,
      r.screenings?.name,
      r.seats?.label,
      r.status,
      r.checked_in_at ? fmt(r.checked_in_at, ev.time_zone) : "",
      guestLinkUrl(r.guests.id, r.guests.link_version),
    ]
      .map(esc)
      .join(","),
  );
  await audit(m.orgId, m.email, "export.tickets", { eventId: ev.id, entity: "event", entityId: ev.id, details: { rows: rows.length } });
  return new Response("﻿" + [head.join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ev.code}-tickets.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
