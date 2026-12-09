import { db } from "@/lib/supabase";
import { getLang, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { Field, Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { canManageVenues, listHalls, listVenues, type Hall, type Venue } from "@/lib/venues";
import { addPresetVenue, deleteHall, deleteVenue, saveHall, saveVenue } from "../venue-actions";
import Link from "next/link";
import { SeatMap } from "@/components/seat-map";
import { layoutTotal, seatedTotal, standingTotal } from "@/lib/layout";
import { VENUE_PRESETS } from "@/lib/venue-presets";
import { VENUE_TYPES, venueTypeKey } from "@/lib/event-types";

export default async function VenuesPage({ searchParams }: PageProps<"/admin/venues">) {
  const m = await requireMember();
  const lang = await getLang();
  const sp = await searchParams;
  const L = (k: Key) => t(lang, k);
  const edit = canManageVenues(m);
  const [venues, halls, evRes] = await Promise.all([
    listVenues(m.orgId),
    listHalls(m.orgId),
    db().from("events").select("venue_id").eq("org_id", m.orgId).not("venue_id", "is", null),
  ]);
  const used = new Set(((evRes.data ?? []) as { venue_id: string }[]).map((e) => e.venue_id));

  const venueFields = (v?: Venue) => (
    <>
      <Field label={L("venueName")}>
        <input className="input" name="name" required maxLength={120} defaultValue={v?.name ?? ""} placeholder="Grand Cinemas, Al Hamra Tower" />
      </Field>
      <Field label={L("venueType")}>
        <select className="input" name="type" defaultValue={v?.type ?? "cinema"}>
          {VENUE_TYPES.map((vt) => (
            <option key={vt} value={vt}>
              {L(venueTypeKey(vt))}
            </option>
          ))}
        </select>
      </Field>
      <Field label={L("address")}>
        <input className="input" name="address" defaultValue={v?.address ?? ""} />
      </Field>
      <Field label={L("mapLink")}>
        <input className="input ltr" name="map_url" type="url" defaultValue={v?.map_url ?? ""} />
      </Field>
    </>
  );

  const hallRow = (v: Venue, h?: Hall) => (
    <form key={h?.id ?? "new"} action={saveHall} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1.4fr_auto_auto]">
      <input type="hidden" name="venue_id" value={v.id} />
      {h && <input type="hidden" name="hall_id" value={h.id} />}
      <Field label={L("screeningName")}>
        <input className="input" name="name" required maxLength={60} defaultValue={h?.name ?? ""} placeholder="Hall 6" />
      </Field>
      <Field label={L("capacity")} help={h?.layout ? L("fromLayout") : undefined}>
        <input className="input ltr" type="number" min={1} max={10000} name="capacity" defaultValue={h?.capacity ?? ""} placeholder="250" disabled={!!h?.layout} />
      </Field>
      <Field label={L("seatingMode")} help={h?.layout ? L("fromLayout") : undefined}>
        <select className="input" name="seating_mode" defaultValue={h?.seating_mode ?? "free"} disabled={!!h?.layout}>
          <option value="free">{L("free")}</option>
          <option value="seated">{L("seated")}</option>
        </select>
      </Field>
      {edit && <button className={`btn btn-sm ${h ? "" : "btn-primary"}`}>{h ? L("save") : L("addHall")}</button>}
      {edit && h && (
        <button formAction={deleteHall} className="btn btn-sm btn-danger" formNoValidate>
          {L("delete")}
        </button>
      )}
    </form>
  );

  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{L("venuesNav")}</h1>
        <p className="max-w-2xl text-sm text-muted">{L("venuesIntro")}</p>
      </div>

      {venues.map((v) => {
        const hs = halls.filter((h) => h.venue_id === v.id);
        return (
          <section key={v.id} className="card space-y-4">
            <form action={saveVenue} className="grid items-end gap-3 sm:grid-cols-2">
              <input type="hidden" name="venue_id" value={v.id} />
              <fieldset disabled={!edit} className="contents">
                {venueFields(v)}
              </fieldset>
              {edit && (
                <div className="sm:col-span-2">
                  <button className="btn btn-sm">{L("save")}</button>
                </div>
              )}
            </form>
            <div className="space-y-3 border-t border-line pt-4">
              <h2 className="font-semibold">
                {L("hallsOf")} · {v.name}
              </h2>
              {hs.length === 0 && <p className="text-sm text-muted">{L("noHalls")}</p>}
              <fieldset disabled={!edit} className="space-y-3">
                {hs.map((h) => (
                  <div key={h.id} className="space-y-2 rounded-lg border border-line p-3">
                    {hallRow(v, h)}
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="font-medium">{L("seatLayout")}:</span>
                      {h.layout ? (
                        <span className="text-muted">
                          {t(lang, "layoutTotals", { seats: seatedTotal(h.layout), standing: standingTotal(h.layout), total: layoutTotal(h.layout) })}
                        </span>
                      ) : (
                        <span className="text-muted">{L("noLayout")}</span>
                      )}
                      <Link href={`/admin/venues/halls/${h.id}`} className="btn btn-sm ms-auto">
                        {h.layout ? (edit ? L("editLayout") : L("seatLayout")) : L("drawLayout")}
                      </Link>
                    </div>
                    {h.layout && (
                      <Link href={`/admin/venues/halls/${h.id}`} className="block rounded border border-line p-2 hover:border-brand">
                        <SeatMap layout={h.layout} size="sm" stageLabel={L("stage")} />
                      </Link>
                    )}
                  </div>
                ))}
              </fieldset>
              {edit && <div className="border-t border-dashed border-line pt-3">{hallRow(v)}</div>}
            </div>
            {edit && !used.has(v.id) && (
              <form action={deleteVenue} className="border-t border-line pt-3">
                <input type="hidden" name="venue_id" value={v.id} />
                <ConfirmButton label={L("deleteVenue")} question={L("deleteVenueQ")} className="btn btn-sm btn-danger" />
              </form>
            )}
          </section>
        );
      })}

      {edit && (
        <section className="card space-y-3">
          <div className="space-y-1">
            <h2 className="font-semibold">{L("presetsTitle")}</h2>
            <p className="max-w-2xl text-sm text-muted">{L("presetsHelp")}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {VENUE_PRESETS.map((p) => {
              const have = venues.find((v) => v.name === p.name);
              const missing = p.halls.filter((ph) => !halls.some((h) => h.venue_id === have?.id && h.name === ph.name));
              return (
                <form key={p.key} action={addPresetVenue} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                  <input type="hidden" name="preset" value={p.key} />
                  <span className="font-medium">{p.name}</span>
                  <span className="text-sm text-muted">
                    {p.halls.map((h) => `${h.name} · ${layoutTotal(h.layout).toLocaleString("en")}`).join("  ·  ")}
                  </span>
                  {missing.length ? (
                    <button className="btn btn-sm btn-primary mt-auto self-start">{L("addPreset")}</button>
                  ) : (
                    <span className="pill pill-green mt-auto self-start">{L("presetAdded")}</span>
                  )}
                </form>
              );
            })}
          </div>
        </section>
      )}

      {edit && (
        <form action={saveVenue} className="card grid items-end gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">{L("newVenue")}</h2>
          {venueFields()}
          <div className="sm:col-span-2">
            <button className="btn btn-primary">{L("add")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
