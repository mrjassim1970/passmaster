import { db } from "@/lib/supabase";
import { getLang, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { Field, Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { canManageVenues, listHalls, listVenues, type Hall, type Venue } from "@/lib/venues";
import { deleteHall, deleteVenue, saveHall, saveVenue } from "../venue-actions";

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
      <Field label={L("capacity")}>
        <input className="input ltr" type="number" min={1} max={10000} name="capacity" defaultValue={h?.capacity ?? ""} placeholder="250" />
      </Field>
      <Field label={L("seatingMode")}>
        <select className="input" name="seating_mode" defaultValue={h?.seating_mode ?? "free"}>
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
            <form action={saveVenue} className="grid items-end gap-3 sm:grid-cols-3">
              <input type="hidden" name="venue_id" value={v.id} />
              <fieldset disabled={!edit} className="contents">
                {venueFields(v)}
              </fieldset>
              {edit && (
                <div className="sm:col-span-3">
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
                {hs.map((h) => hallRow(v, h))}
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
        <form action={saveVenue} className="card grid items-end gap-3 sm:grid-cols-3">
          <h2 className="font-semibold sm:col-span-3">{L("newVenue")}</h2>
          {venueFields()}
          <div className="sm:col-span-3">
            <button className="btn btn-primary">{L("add")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
