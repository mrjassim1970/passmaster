import { db, must } from "@/lib/supabase";
import { can, canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { isoToLocalInput } from "@/lib/time";
import { ConfirmButton } from "@/components/client";
import { Field, Flash } from "@/components/server";
import type { Screening } from "@/lib/tickets";
import { saveScreening, setEventStatus, updateEvent } from "../../actions";
import Link from "next/link";
import { canManageVenues, listHalls, listVenues } from "@/lib/venues";
import { EventWhere } from "@/components/event-where";
import { asEventType, EVENT_TYPES, eventTypeKey, whereLabels } from "@/lib/event-types";

export default async function EventOverview({ params, searchParams }: PageProps<"/admin/events/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const screenings = must(await db().from("screenings").select("*").eq("event_id", ev.id).order("sort").order("created_at")) as Screening[];
  const tz = ev.time_zone;
  const [venues, halls] = await Promise.all([listVenues(m.orgId), listHalls(m.orgId, ev.venue_id)]);
  const manageLink = canManageVenues(m) && (
    <Link href="/admin/venues" className="text-xs text-brand underline">
      {t(lang, "manageVenues")}
    </Link>
  );

  const screeningForm = (sc?: Screening) => (
    <form key={sc?.id ?? "new"} action={saveScreening} className="grid sm:grid-cols-6 gap-2 items-end border-t border-line pt-3">
      <input type="hidden" name="event_id" value={ev.id} />
      {sc && <input type="hidden" name="screening_id" value={sc.id} />}
      {halls.length ? (
        <Field label={t(lang, "hall")}>
          <select className="input" name="hall_id" required defaultValue={sc?.hall_id ?? (sc ? "" : halls[0].id)}>
            {sc && !sc.hall_id && <option value="">{sc.name}</option>}
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {h.capacity ? ` · ${h.capacity}` : ""}
              </option>
            ))}
          </select>
          {sc && !sc.hall_id && <input type="hidden" name="name" value={sc.name} />}
        </Field>
      ) : (
        <Field label={t(lang, "screeningName")}>
          <input className="input" name="name" defaultValue={sc?.name ?? ""} required />
        </Field>
      )}
      <Field label={t(lang, "startsAt")}>
        <input className="input ltr" type="datetime-local" name="starts_at" defaultValue={isoToLocalInput(sc?.starts_at, tz)} />
      </Field>
      <Field label={t(lang, "doorsOpen")}>
        <input className="input ltr" type="datetime-local" name="doors_open" defaultValue={isoToLocalInput(sc?.doors_open, tz)} />
      </Field>
      <Field label={t(lang, "doorsClose")}>
        <input className="input ltr" type="datetime-local" name="doors_close" defaultValue={isoToLocalInput(sc?.doors_close, tz)} />
      </Field>
      <Field label={t(lang, "seatingMode")}>
        <select className="input" name="seating_mode" defaultValue={sc?.seating_mode ?? "seated"}>
          <option value="seated">{t(lang, "seated")}</option>
          <option value="free">{t(lang, "free")}</option>
        </select>
      </Field>
      <Field label={t(lang, "capacity")}>
        <input className="input ltr" type="number" min={1} max={10000} name="capacity" defaultValue={sc?.capacity ?? ""} />
      </Field>
      <Field label={t(lang, "rowPriority")}>
        <input className="input ltr" name="row_priority" defaultValue={sc?.row_priority ?? ""} />
      </Field>
      {edit && (
        <div className="sm:col-span-6">
          <button className="btn btn-sm" type="submit">
            {sc ? t(lang, "save") : t(lang, "add")}
          </button>
        </div>
      )}
    </form>
  );

  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-semibold">{t(lang, "screenings")}</h2>
          {halls.length > 0 && <span className="text-xs text-muted">{t(lang, "hallDefaults")}</span>}
          {manageLink}
        </div>
        {screenings.map((sc) => (
          screeningForm(sc)
        ))}
        {edit && screeningForm()}
      </section>

      <form action={updateEvent} className="card grid sm:grid-cols-2 gap-3">
        <h2 className="font-semibold sm:col-span-2">{t(lang, "settings")}</h2>
        <input type="hidden" name="event_id" value={ev.id} />
        <Field label={t(lang, "eventName")}>
          <input className="input" name="name" defaultValue={ev.name} required />
        </Field>
        {venues.length ? (
          <>
            <EventWhere
              venues={venues}
              labels={whereLabels(lang)}
              defaults={{ type: asEventType(ev.type), venueId: ev.venue_id, movieTitle: ev.movie_title }}
              showHall={false}
              legacyVenue={ev.venue_id ? "—" : ev.venue}
            />
            {!ev.venue_id && ev.venue && <input type="hidden" name="venue" value={ev.venue} />}
            <div className="flex items-end">{manageLink}</div>
          </>
        ) : (
          <>
            <Field label={t(lang, "eventType")}>
              <select className="input" name="type" defaultValue={ev.type}>
                {EVENT_TYPES.map((x) => (
                  <option key={x} value={x}>
                    {t(lang, eventTypeKey(x))}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, "venue")} help={t(lang, "noVenuesYet")}>
              <input className="input" name="venue" defaultValue={ev.venue ?? ""} />
            </Field>
            <Field label={t(lang, "movieTitle")}>
              <input className="input" name="movie_title" defaultValue={ev.movie_title ?? ""} />
            </Field>
          </>
        )}
        <Field label={t(lang, "address")}>
          <input className="input" name="address" defaultValue={ev.address ?? ""} />
        </Field>
        <Field label={t(lang, "mapLink")}>
          <input className="input ltr" name="map_url" type="url" defaultValue={ev.map_url ?? ""} />
        </Field>
        <Field label={t(lang, "startsAt")}>
          <input className="input ltr" type="datetime-local" name="starts_at" defaultValue={isoToLocalInput(ev.starts_at, tz)} />
        </Field>
        <Field label={t(lang, "notesEn")}>
          <textarea className="input" name="notes" rows={3} defaultValue={ev.notes ?? ""} />
        </Field>
        <Field label={t(lang, "notesAr")}>
          <textarea className="input" dir="rtl" name="notes_ar" rows={3} defaultValue={ev.notes_ar ?? ""} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="hosts_can_edit" defaultChecked={ev.hosts_can_edit} />
          {t(lang, "hostsCanEdit")}
        </label>
        {edit && (
          <div className="sm:col-span-2">
            <button className="btn btn-primary" type="submit">
              {t(lang, "save")}
            </button>
          </div>
        )}
      </form>

      {edit && can(m, "events") && (
        <form action={setEventStatus} className="card flex items-center gap-3">
          <input type="hidden" name="event_id" value={ev.id} />
          <input type="hidden" name="status" value={ev.status === "active" ? "closed" : "active"} />
          <p className="text-sm text-muted flex-1">{t(lang, "closeEventHelp")}</p>
          <ConfirmButton
            className="btn btn-danger"
            label={t(lang, ev.status === "active" ? "closeEvent" : "reopenEvent")}
            question={t(lang, ev.status === "active" ? "closeEvent" : "reopenEvent") + "?"}
          />
        </form>
      )}
    </div>
  );
}
