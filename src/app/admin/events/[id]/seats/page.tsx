import Link from "next/link";
import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { ConfirmButton } from "@/components/client";
import { Field, Flash } from "@/components/server";
import type { Screening, Seat } from "@/lib/tickets";
import { allocate, clearSeats, cycleSeat, generateSeats, importSeats, loadHallLayout } from "../../../actions";
import { SeatMap } from "@/components/seat-map";
import { cleanLayout } from "@/lib/venues";

export default async function SeatsPage({ params, searchParams }: PageProps<"/admin/events/[id]/seats">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const S = must(await db().from("screenings").select("*").eq("event_id", ev.id).order("sort").order("created_at")) as Screening[];
  const sc = S.find((x) => x.id === sp.s) ?? S[0];
  if (!sc) return <p className="text-muted">{t(lang, "emptyList")}</p>;
  const [seatsRes, ticketsRes] = await Promise.all([
    db().from("seats").select("*").eq("screening_id", sc.id).limit(5000),
    db().from("tickets").select("seat_id, status, guests(name)").eq("screening_id", sc.id).in("status", ["active", "checked_in"]).not("seat_id", "is", null),
  ]);
  const seats = must(seatsRes) as Seat[];
  const layout = cleanLayout(sc.layout);
  const byLabel = new Map(seats.map((x) => [x.label, x]));
  // the hall this screening uses, when it has a seat layout that can be loaded
  const hall = sc.hall_id
    ? ((await db().from("venue_halls").select("name").eq("id", sc.hall_id).not("layout", "is", null).maybeSingle()).data as { name: string } | null)
    : null;
  const taken = new Map(
    (must(ticketsRes) as unknown as { seat_id: string; status: string; guests: { name: string } | null }[]).map((x) => [x.seat_id, x]),
  );
  const rows = new Map<string, Seat[]>();
  for (const s of seats) (rows.get(s.row) ?? rows.set(s.row, []).get(s.row)!).push(s);
  const rowNames = [...rows.keys()].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  rowNames.forEach((r) => rows.get(r)!.sort((a, b) => a.number - b.number));
  const count = (st: string) => seats.filter((s) => (taken.has(s.id) ? "assigned" : s.status) === st).length;
  const hidden = (
    <>
      <input type="hidden" name="event_id" value={ev.id} />
      <input type="hidden" name="screening_id" value={sc.id} />
    </>
  );
  /** One seat: click to cycle available → held → blocked; assigned seats show the guest. Free seats take their zone colour. */
  const seatCell = (s: Seat, zoneColor?: string) => {
    const tk = taken.get(s.id);
    const cls = tk
      ? tk.status === "checked_in"
        ? "bg-green-600 text-white"
        : "bg-blue-600 text-white"
      : s.status === "held"
        ? "bg-amber-300"
        : s.status === "blocked"
          ? "bg-red-300 line-through"
          : "bg-white";
    const style = !tk && s.status === "available" && zoneColor ? { background: zoneColor + "33", borderColor: zoneColor } : undefined;
    const title = `${s.label} · ${s.zone}${tk?.guests ? " · " + tk.guests.name : ""}`;
    return edit && !tk ? (
      <form key={s.id} action={cycleSeat}>
        {hidden}
        <input type="hidden" name="seat_id" value={s.id} />
        <button title={title} style={style} className={`w-8 h-7 text-[10px] border border-line rounded ${cls}`}>
          {s.number}
        </button>
      </form>
    ) : (
      <span key={s.id} title={title} style={style} className={`w-8 h-7 text-[10px] border border-line rounded inline-flex items-center justify-center ${cls}`}>
        {s.number}
      </span>
    );
  };

  const loadForm = edit && hall && (
    <form action={loadHallLayout} className="card flex flex-wrap items-center gap-3">
      {hidden}
      <p className="flex-1 text-sm text-muted">{t(lang, "loadHallLayoutHelp", { hall: hall.name })}</p>
      <button className="btn btn-sm">{t(lang, "loadHallLayout")}</button>
    </form>
  );

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="flex flex-wrap gap-2">
        {S.map((x) => (
          <Link key={x.id} href={`?s=${x.id}`} className={`btn btn-sm ${x.id === sc.id ? "btn-primary" : ""}`}>
            {x.name}
          </Link>
        ))}
      </div>
      {sc.seating_mode === "free" ? (
        <>
          <p className="card text-muted">
            {t(lang, "freeSeating")}
            {sc.capacity ? ` · ${t(lang, "capacity")}: ${sc.capacity}` : ""}
          </p>
          {loadForm}
        </>
      ) : (
        <>
          <div className="card space-y-2">
            <div className="flex flex-wrap gap-3 text-sm items-center">
              <span>
                {seats.length} {t(lang, "seats")}
              </span>
              <span className="pill">{count("available")} {t(lang, "available")}</span>
              <span className="pill pill-amber">{count("held")} {t(lang, "held")}</span>
              <span className="pill pill-red">{count("blocked")} {t(lang, "blocked")}</span>
              <span className="pill pill-blue">{count("assigned")} {t(lang, "assigned")}</span>
              {edit && (
                <form action={allocate} className="ms-auto">
                  {hidden}
                  <input type="hidden" name="back" value={`/admin/events/${ev.id}/seats`} />
                  <button className="btn btn-primary btn-sm">{t(lang, "allocate")}</button>
                </form>
              )}
            </div>
            {edit && <p className="text-xs text-muted">{t(lang, "seatClickHelp")}</p>}
            {layout ? (
              <SeatMap
                layout={layout}
                stageLabel={t(lang, "stage")}
                seat={({ label, color }) => {
                  const s = byLabel.get(label);
                  if (!s) return <span className="inline-block h-6 w-7" />; // seat removed from this event
                  return seatCell(s, color);
                }}
              />
            ) : (
            <div className="overflow-x-auto ltr" dir="ltr">
              <div className="space-y-1 min-w-max">
                {rowNames.map((r) => (
                  <div key={r} className="flex items-center gap-1">
                    <span className="w-6 text-xs text-muted text-right">{r}</span>
                    {rows.get(r)!.map((s) => seatCell(s))}
                  </div>
                ))}
              </div>
            </div>
            )}
          </div>
          {loadForm}
          {edit && (
            <div className="grid md:grid-cols-2 gap-4">
              <form action={generateSeats} className="card grid grid-cols-2 gap-2">
                <h3 className="font-semibold col-span-2">{t(lang, "generateSeats")}</h3>
                {hidden}
                <Field label={t(lang, "rows")}>
                  <input className="input ltr" name="rows" placeholder="A-M" required />
                </Field>
                <Field label={t(lang, "seatNumbers")}>
                  <input className="input ltr" name="numbers" placeholder="1-24" required />
                </Field>
                <Field label={t(lang, "zone")}>
                  <input className="input" name="zone" defaultValue="General" />
                </Field>
                <div className="flex items-end">
                  <button className="btn" type="submit">
                    {t(lang, "generateSeats")}
                  </button>
                </div>
              </form>
              <form action={importSeats} className="card space-y-2">
                <h3 className="font-semibold">{t(lang, "importSeats")}</h3>
                {hidden}
                <p className="text-xs text-muted">{t(lang, "importSeatsHelp")}</p>
                <textarea className="input ltr font-mono text-xs" name="csv" rows={5} placeholder={"row,seat,zone,status\nF,12,VIP,available"} />
                <button className="btn" type="submit">
                  {t(lang, "import")}
                </button>
              </form>
              <form action={clearSeats}>
                {hidden}
                <ConfirmButton className="btn btn-danger btn-sm" label={t(lang, "clearSeats")} question={t(lang, "clearSeats") + "?"} />
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
