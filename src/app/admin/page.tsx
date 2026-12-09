import Link from "next/link";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { db, must } from "@/lib/supabase";
import { can, canSeeEvent, getLang, requireMember, type EventRow } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { Field, Flash } from "@/components/server";
import { createEvent } from "./actions";
import { listHalls, listVenues } from "@/lib/venues";
import { EVENT_TABS } from "@/lib/event-tabs";
import { EventWhere } from "@/components/event-where";
import { EVENT_TYPES, eventTypeKey, whereLabels } from "@/lib/event-types";

/**
 * Current events (open, not yet over) come first, soonest at the top; closed and past ones are folded away below.
 * An event counts as over 12 hours after it starts, the same rule as the public website.
 */
function splitEvents(events: EventRow[]) {
  const over = Date.now() - 12 * 3600_000;
  const isCurrent = (e: EventRow) => e.status === "active" && (!e.starts_at || new Date(e.starts_at).getTime() >= over);
  return {
    current: events.filter(isCurrent).sort((a, b) => (a.starts_at ?? "9999").localeCompare(b.starts_at ?? "9999")),
    earlier: events.filter((e) => !isCurrent(e)),
  };
}

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const m = await requireMember();
  const lang = await getLang();
  const sp = await searchParams;
  const events = (must(await db().from("events").select("id,name,code,type,movie_title,venue,starts_at,status,time_zone").eq("org_id", m.orgId).order("starts_at", { ascending: false })) as EventRow[]).filter(
    (e) => canSeeEvent(m, e.id),
  );
  const posterRows = events.length
    ? ((await db().from("event_media").select("event_id,path").eq("kind", "poster").in("event_id", events.map((e) => e.id))).data ?? [])
    : [];
  const posters = new Map((posterRows as { event_id: string; path: string }[]).map((p) => [p.event_id, p.path]));
  const [venues, halls] = await Promise.all([listVenues(m.orgId), listHalls(m.orgId)]);
  const canCreate = can(m, "events");
  const { current, earlier } = splitEvents(events);
  const card = (e: EventRow) => (
          <div key={e.id} className="card flex flex-col gap-3 hover:border-brand">
            <Link href={`/admin/events/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3">
              {posters.get(e.id) && (
                <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded">
                  <Image src={mediaUrl(posters.get(e.id)!)} alt="" fill sizes="44px" className="object-cover" />
                </span>
              )}
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block font-semibold leading-snug">{e.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <span className="pill ltr">{e.code}</span>
                  <span className="pill">{t(lang, eventTypeKey(e.type))}</span>
                  <span className={`pill ${e.status === "active" ? "pill-green" : ""}`}>{t(lang, e.status)}</span>
                  <span>{fmt(e.starts_at, e.time_zone, lang)}</span>
                </span>
                {e.venue && <span className="block truncate text-sm text-muted">{e.venue}</span>}
              </span>
            </Link>
            {/* every section of the event, one tap away */}
            <nav className="grid grid-cols-2 gap-2 border-t border-line pt-3 sm:flex sm:flex-wrap">
              {EVENT_TABS.map(([p, k]) => (
                <Link key={k} href={`/admin/events/${e.id}${p}`} className={`btn btn-sm ${p === "" ? "btn-primary" : ""}`}>
                  {t(lang, k)}
                </Link>
              ))}
            </nav>
          </div>
  );
  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <h1 className="text-2xl font-bold">{t(lang, "events")}</h1>
      <div className="grid gap-3">
        {current.length === 0 && <p className="text-muted">{t(lang, "noCurrentEvents")}</p>}
        {current.map(card)}
      </div>
      {earlier.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">
            {t(lang, "closedPastEvents")} ({earlier.length})
          </summary>
          <div className="mt-3 grid gap-3">{earlier.map(card)}</div>
        </details>
      )}
      {canCreate && (
        <form action={createEvent} className="card grid sm:grid-cols-2 gap-3">
          <h2 className="font-semibold sm:col-span-2">{t(lang, "newEvent")}</h2>
          {/* type first, then where, then the name */}
          {venues.length ? (
            <EventWhere
              venues={venues}
              halls={halls.map((h) => ({ id: h.id, venue_id: h.venue_id, name: h.name, capacity: h.capacity, hasLayout: !!h.layout }))}
              labels={whereLabels(lang)}
              defaults={{ type: "concert", venueId: venues.length === 1 ? venues[0].id : "" }}
              venueRequired
            />
          ) : (
            <>
              <Field label={t(lang, "eventType")}>
                <select className="input" name="type" defaultValue="concert">
                  {EVENT_TYPES.map((x) => (
                    <option key={x} value={x}>
                      {t(lang, eventTypeKey(x))}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t(lang, "cinema")} help={t(lang, "noVenuesYet")}>
                <input className="input" name="venue" placeholder="Grand Cinemas, Al Hamra Tower" />
              </Field>
              <Field label={t(lang, "movieTitle")}>
                <input className="input" name="movie_title" />
              </Field>
            </>
          )}
          <Field label={t(lang, "eventName")}>
            <input className="input" name="name" required placeholder="Concert Night — Live" />
          </Field>
          <Field label={t(lang, "codePrefix")} help={t(lang, "codePrefixHelp")}>
            <input className="input ltr uppercase" name="code" required maxLength={5} placeholder="CN26" />
          </Field>
          <Field label={t(lang, "startsAt")}>
            <input className="input ltr" name="starts_at" type="datetime-local" />
          </Field>
          <p className="text-sm text-muted sm:col-span-2">{t(lang, "mediaAfterCreate")}</p>
          <div className="flex items-end">
            <button className="btn btn-primary w-full sm:w-auto" type="submit">
              {t(lang, "create")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
