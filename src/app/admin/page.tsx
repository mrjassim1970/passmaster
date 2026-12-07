import Link from "next/link";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { db, must } from "@/lib/supabase";
import { canSeeEvent, getLang, requireMember, type EventRow } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { Field, Flash } from "@/components/server";
import { createEvent } from "./actions";
import { listHalls, listVenues } from "@/lib/venues";
import { EVENT_TABS } from "@/lib/event-tabs";

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const m = await requireMember();
  const lang = await getLang();
  const sp = await searchParams;
  const events = (must(await db().from("events").select("id,name,code,movie_title,venue,starts_at,status,time_zone").eq("org_id", m.orgId).order("starts_at", { ascending: false })) as EventRow[]).filter(
    (e) => canSeeEvent(m, e.id),
  );
  const posterRows = events.length
    ? ((await db().from("event_media").select("event_id,path").eq("kind", "poster").in("event_id", events.map((e) => e.id))).data ?? [])
    : [];
  const posters = new Map((posterRows as { event_id: string; path: string }[]).map((p) => [p.event_id, p.path]));
  const [venues, halls] = await Promise.all([listVenues(m.orgId), listHalls(m.orgId)]);
  const canCreate = m.role === "org_admin" || (m.role === "event_manager" && m.eventIds === null);
  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <h1 className="text-2xl font-bold">{t(lang, "events")}</h1>
      <div className="grid gap-3">
        {events.length === 0 && <p className="text-muted">{t(lang, "emptyList")}</p>}
        {events.map((e) => (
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
        ))}
      </div>
      {canCreate && (
        <form action={createEvent} className="card grid sm:grid-cols-2 gap-3">
          <h2 className="font-semibold sm:col-span-2">{t(lang, "newEvent")}</h2>
          <Field label={t(lang, "eventName")}>
            <input className="input" name="name" required placeholder="The Angry Birds Movie 3 — Premiere" />
          </Field>
          <Field label={t(lang, "codePrefix")} help={t(lang, "codePrefixHelp")}>
            <input className="input ltr uppercase" name="code" required maxLength={5} placeholder="AB3" />
          </Field>
          <Field label={t(lang, "movieTitle")}>
            <input className="input" name="movie_title" />
          </Field>
          {venues.length ? (
            <>
              <Field label={t(lang, "cinema")}>
                <select className="input" name="venue_id" required defaultValue={venues.length === 1 ? venues[0].id : ""}>
                  <option value="" disabled>
                    {t(lang, "pickVenue")}
                  </option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t(lang, "hall")}>
                <select className="input" name="hall_id" defaultValue="">
                  <option value="">{t(lang, "pickHall")}</option>
                  {venues.map((v) => (
                    <optgroup key={v.id} label={v.name}>
                      {halls
                        .filter((h) => h.venue_id === v.id)
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                            {h.capacity ? ` · ${h.capacity}` : ""}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
            </>
          ) : (
            <Field label={t(lang, "cinema")} help={t(lang, "noVenuesYet")}>
              <input className="input" name="venue" placeholder="Grand Cinemas, Al Hamra Tower" />
            </Field>
          )}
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
