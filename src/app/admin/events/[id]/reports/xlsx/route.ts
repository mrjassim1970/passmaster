import { audit, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { eventTypeKey } from "@/lib/event-types";
import { fmt } from "@/lib/time";
import { loadReport } from "@/lib/report";
import { xlsx, type Cell } from "@/lib/xlsx";

// Excel workbook of the event report: Summary, Sponsors, Arrivals, Tickets.
export async function GET(_req: Request, ctx: RouteContext<"/admin/events/[id]/reports/xlsx">) {
  const { id } = await ctx.params;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const r = await loadReport(ev);
  const L = (k: Parameters<typeof t>[1]) => t(lang, k);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  const summary: Cell[][] = [
    [L("reportSummary"), ""],
    [L("events"), ev.movie_title || ev.name],
    [L("eventType"), L(eventTypeKey(ev.type))],
    [L("venue"), ev.venue],
    [L("dateTime"), fmt(ev.starts_at, ev.time_zone, lang)],
    [t(lang, "updatedAt", { time: fmt(r.generatedAt, ev.time_zone, lang) })],
    [],
    [L("invitedParties"), r.parties],
    [L("ticketsIssued"), r.issued],
    [L("checkedIn"), r.checkedIn],
    [L("toArrive"), r.toArrive],
    [L("cancelled"), r.cancelled],
    [`${L("attendance")} %`, r.pct],
    [],
    ...r.halls.map((h) => [`${h.name} — ${L("hallFill")}`, h.capacity ? `${h.given} / ${h.capacity}` : h.given] as Cell[]),
    ...(r.peak ? [[t(lang, "peakTime", { time: r.peak.label, n: r.peak.n })] as Cell[]] : []),
    ...(r.firstIn ? [[t(lang, "firstLastIn", { first: fmt(r.firstIn, ev.time_zone, lang, false), last: fmt(r.lastIn, ev.time_zone, lang, false) })] as Cell[]] : []),
    [],
    [L("byGate"), ""],
    ...r.gates.map((g) => [g.key ? g.name : L("noGate"), g.in] as Cell[]),
    [],
    [L("byCategory"), ""],
    ...r.categories.map((c) => [c.name, `${c.in} / ${c.given}`] as Cell[]),
    [],
    [L("doorIssues"), ""],
    ...r.doorIssues.map((d) => [d.result, d.n] as Cell[]),
  ];

  const sponsors: Cell[][] = [
    [L("sponsors"), L("allowance"), L("given"), L("checkedIn"), L("notArrived"), `${L("usedPct")} %`],
    ...r.sponsors.map((s) => [s.key ? s.name : L("direct"), s.quota ?? null, s.given, s.in, s.given - s.in, pct(s.in, s.given)] as Cell[]),
  ];

  const arrivals: Cell[][] = [["Time", L("checkedIn")], ...r.arrivals.map((a) => [a.label, a.n] as Cell[])];

  const tickets: Cell[][] = [
    ["Nº", "Reference", "Guest", "Plus-one", "Phone", "Company", "Category", L("sponsors"), "Hall", "Seat", "Status", "Checked in at", "Gate"],
    ...r.tickets.map(
      (x) =>
        [
          x.serial,
          x.reference,
          x.guests?.name,
          x.idx > 1 ? (x.plus_one_name ?? "") : "",
          x.guests?.phone,
          x.guests?.company,
          x.guests?.category,
          r.hostName(x.guests?.host_id),
          r.hallName(x.screening_id),
          x.seats?.label,
          x.status,
          x.checked_in_at ? fmt(x.checked_in_at, ev.time_zone, "en") : "",
          r.gateName(x.checked_in_gate),
        ] as Cell[],
    ),
  ];

  const file = xlsx([
    { name: L("reportSummary"), rows: summary, widths: [34, 44] },
    { name: L("sponsors"), rows: sponsors, widths: [32, 12, 10, 12, 12, 12] },
    { name: L("arrivalsChart").slice(0, 31), rows: arrivals, widths: [12, 12] },
    { name: L("reportTickets"), rows: tickets, widths: [6, 16, 28, 20, 16, 20, 14, 24, 12, 8, 12, 28, 14] },
  ]);

  await audit(m.orgId, m.email, "export.report", { eventId: ev.id, entity: "event", entityId: ev.id, details: { tickets: r.tickets.length } });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(Buffer.from(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${ev.code}-report-${day}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
