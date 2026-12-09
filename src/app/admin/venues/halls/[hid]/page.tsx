import Link from "next/link";
import { notFound } from "next/navigation";
import { getLang, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { Field, Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { SeatMap } from "@/components/seat-map";
import { canManageVenues, getHall } from "@/lib/venues";
import { layoutTotal, rowsToText, seatedTotal, standingTotal, ZONE_COLORS, type Zone } from "@/lib/layout";
import { clearHallLayout, saveHallLayout } from "../../../venue-actions";

export default async function HallLayoutPage({ params, searchParams }: PageProps<"/admin/venues/halls/[hid]">) {
  const m = await requireMember();
  const lang = await getLang();
  const L = (k: Key) => t(lang, k);
  const { hid } = await params;
  const sp = await searchParams;
  const hall = await getHall(m.orgId, hid);
  if (!hall) notFound();
  const edit = canManageVenues(m);
  const layout = hall.layout;
  // the existing zones plus one empty block to add a new zone
  const blocks: (Zone | null)[] = [...(layout?.zones ?? []), null];

  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="space-y-1">
        <Link href="/admin/venues" className="text-sm text-muted hover:underline">
          ← {L("backToVenues")}
        </Link>
        <h1 className="text-2xl font-bold">
          {hall.venue_name} · {hall.name}
        </h1>
        <p className="text-sm text-muted">
          {L("seatLayout")}
          {layout && <> · {t(lang, "layoutTotals", { seats: seatedTotal(layout), standing: standingTotal(layout), total: layoutTotal(layout) })}</>}
        </p>
        {layout?.note && <p className="max-w-2xl text-xs text-muted">{layout.note}</p>}
      </div>

      <section className="card">{layout ? <SeatMap layout={layout} stageLabel={L("stage")} /> : <p className="text-muted">{L("noLayout")}</p>}</section>

      {edit && (
        <form action={saveHallLayout} className="space-y-4">
          <input type="hidden" name="hall_id" value={hall.id} />
          {blocks.map((z, i) => (
            <fieldset key={i} className={`card grid gap-3 sm:grid-cols-[2fr_1.2fr_auto] ${z ? "" : "border-dashed"}`}>
              <legend className="px-1 text-sm font-semibold">{z ? z.name : L("addZone")}</legend>
              <Field label={L("zoneName")} help={z ? L("zoneRemoveHelp") : undefined}>
                <input className="input" name="zone_name" maxLength={40} defaultValue={z?.name ?? ""} placeholder="Balcony" />
              </Field>
              <Field label={L("zoneType")}>
                <select className="input" name="zone_kind" defaultValue={z?.kind ?? "seated"}>
                  <option value="seated">{L("seated")}</option>
                  <option value="standing">{L("standingZone")}</option>
                </select>
              </Field>
              <Field label={L("zoneColor")}>
                <input className="input h-10 w-16 p-1" type="color" name="zone_color" defaultValue={z?.color ?? ZONE_COLORS[i % ZONE_COLORS.length]} />
              </Field>
              <div className="sm:col-span-2">
                <Field label={L("rowsSpec")} help={L("rowsSpecHelp")}>
                  <textarea
                    className="input ltr font-mono text-xs"
                    name="zone_rows"
                    rows={z?.kind === "seated" ? Math.min(Math.max(z.rows.length, 3), 14) : 3}
                    defaultValue={z?.kind === "seated" ? rowsToText(z.rows) : ""}
                    placeholder={"A-F 20 | 5 15\nG 22"}
                  />
                </Field>
              </div>
              <Field label={`${L("capacity")} (${L("standingZone")})`}>
                <input className="input ltr" type="number" min={1} max={10000} name="zone_capacity" defaultValue={z?.kind === "standing" ? z.capacity : ""} />
              </Field>
            </fieldset>
          ))}
          <div className="card">
            <Field label={L("layoutNote")}>
              <input className="input" name="note" maxLength={300} defaultValue={layout?.note ?? ""} />
            </Field>
          </div>
          <button className="btn btn-primary">{L("save")}</button>
        </form>
      )}

      {edit && layout && (
        <form action={clearHallLayout}>
          <input type="hidden" name="hall_id" value={hall.id} />
          <ConfirmButton label={L("clearLayout")} question={L("clearLayoutQ")} className="btn btn-sm btn-danger" />
        </form>
      )}
    </div>
  );
}
