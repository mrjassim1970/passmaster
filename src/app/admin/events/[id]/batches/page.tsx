import Image from "next/image";
import Link from "next/link";
import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { nextFreeSerial, type Batch } from "@/lib/batches";
import { Field, Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { cancelBatch, generateBatch } from "../../../batch-actions";

type Row = { id: string; batch_id: string; serial: number | null; status: string; reference: string; seats: { label: string } | null };
const pad3 = (n: number) => String(n).padStart(3, "0");

export default async function BatchesPage({ params, searchParams }: PageProps<"/admin/events/[id]/batches">) {
  const { id } = await params;
  const sp = (await searchParams) as Record<string, string | undefined>;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id) && ev.status === "active";

  const [hosts, screenings, batches, next] = await Promise.all([
    db().from("hosts").select("id,name,quota,category").eq("event_id", ev.id).order("name").then((r) => (r.data ?? []) as { id: string; name: string; quota: number; category: string | null }[]),
    db().from("screenings").select("id,name,seating_mode,capacity").eq("event_id", ev.id).order("sort").order("created_at").then((r) => (r.data ?? []) as { id: string; name: string; seating_mode: string; capacity: number | null }[]),
    db().from("ticket_batches").select("*").eq("event_id", ev.id).order("serial_from").then((r) => (r.data ?? []) as Batch[]),
    nextFreeSerial(ev.id),
  ]);
  const tickets = batches.length
    ? (must(await db().from("tickets").select("id,batch_id,serial,status,reference,seats(label)").in("batch_id", batches.map((b) => b.id)).order("serial")) as unknown as Row[])
    : [];
  const live = await Promise.all(
    screenings.map(async (s) => (await db().from("tickets").select("id", { count: "exact", head: true }).eq("screening_id", s.id).in("status", ["active", "checked_in"])).count ?? 0),
  );
  const kinds = new Set(((await db().from("event_media").select("kind").eq("event_id", ev.id)).data ?? []).map((r: { kind: string }) => r.kind));
  const hostName = new Map(hosts.map((h) => [h.id, h.name]));
  const screenName = new Map(screenings.map((s) => [s.id, s.name]));
  const fromDefault = sp.from ?? String(next);
  const toDefault = sp.to ?? String(next + 19);

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg} err={sp.err} />
      <p className="text-sm text-muted">{t(lang, "batchesIntro")}</p>

      <section className="card flex flex-wrap gap-5">
        <a href={`/admin/events/${ev.id}/ticket-preview`} target="_blank" rel="noopener" className="block shrink-0 overflow-hidden rounded-xl border border-line" title={t(lang, "openFullSize")}>
          <Image src={`/admin/events/${ev.id}/ticket-preview`} alt={t(lang, "ticketTemplate")} width={216} height={384} unoptimized />
        </a>
        <div className="min-w-56 flex-1 space-y-3">
          <h2 className="font-semibold">{t(lang, "ticketTemplate")}</h2>
          <p className="text-sm text-muted">{t(lang, "tplHelp")}</p>
          <ol className="space-y-2 text-sm">
            {[
              [kinds.has("poster") || kinds.has("banner"), "tplPoster"],
              [kinds.has("venue"), "venueLogo"],
              [kinds.has("sponsor"), "tplSponsors"],
            ].map(([ok, k]) => (
              <li key={k as string} className="flex items-center gap-2">
                <span className={`pill ${ok ? "pill-green" : "pill-amber"}`}>{ok ? "✓" : "!"}</span>
                <span className="font-medium">{t(lang, k as "tplPoster")}</span>
                {!ok && (
                  <Link href={`/admin/events/${ev.id}/media`} className="text-brand underline">
                    {t(lang, "tplUpload")}
                  </Link>
                )}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="pill">#</span>
              <span className="font-medium">{t(lang, "tplNumbers")}</span>
            </li>
          </ol>
          <a href={`/admin/events/${ev.id}/ticket-preview`} target="_blank" rel="noopener" className="btn btn-sm">
            {t(lang, "openFullSize")}
          </a>
        </div>
      </section>

      {edit && (
        <form action={generateBatch} className="card grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="event_id" value={ev.id} />
          <h2 className="font-semibold sm:col-span-2">{t(lang, "generateTickets")}</h2>

          <fieldset className="sm:col-span-2 space-y-2">
            <legend className="label">{t(lang, "giveTo")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-start gap-2 rounded-lg border border-line p-3">
                <input type="radio" name="to_type" value="sponsor" defaultChecked={sp.to_type !== "guest"} className="mt-1" />
                <span className="flex-1 space-y-1">
                  <span className="block text-sm font-medium">{t(lang, "toSponsor")}</span>
                  <select name="host_id" className="input" defaultValue={sp.host_id ?? ""}>
                    <option value="">{t(lang, "pickSponsor")}</option>
                    {[...new Set(hosts.map((h) => h.category || "Sponsor"))].map((cat) => (
                      <optgroup key={cat} label={cat}>
                        {hosts
                          .filter((h) => (h.category || "Sponsor") === cat)
                          .map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-line p-3">
                <input type="radio" name="to_type" value="guest" defaultChecked={sp.to_type === "guest"} className="mt-1" />
                <span className="flex-1 space-y-1">
                  <span className="block text-sm font-medium">{t(lang, "toGuest")}</span>
                  <input name="guest_name" className="input" placeholder={t(lang, "guestNameInternal")} defaultValue={sp.guest_name ?? ""} maxLength={120} />
                </span>
              </label>
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, "numberFrom")} help={t(lang, "nextFreeNumber", { n: next })}>
              <input className="input ltr" name="from" type="number" min={1} required defaultValue={fromDefault} />
            </Field>
            <Field label={t(lang, "numberTo")}>
              <input className="input ltr" name="to" type="number" min={1} required defaultValue={toDefault} />
            </Field>
          </div>
          <Field label={t(lang, "hall")}>
            <select name="screening_id" className="input" defaultValue={sp.screening_id ?? screenings[0]?.id}>
              {screenings.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.seating_mode === "free" ? ` (${t(lang, "freeSeating")})` : ""}
                  {s.capacity ? ` · ${t(lang, "placesGiven", { n: live[screenings.indexOf(s)], c: s.capacity })}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label={t(lang, "seatRange")} help={t(lang, "seatRangeHelp")}>
              <input className="input ltr" name="seats" placeholder="G1-G20" defaultValue={sp.seats ?? ""} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <button className="btn btn-primary" type="submit">
              {t(lang, "generate")}
            </button>
          </div>
        </form>
      )}

      {batches.length === 0 && <p className="text-muted">{t(lang, "emptyList")}</p>}
      {batches.map((b) => {
        const mine = tickets.filter((x) => x.batch_id === b.id);
        const liveT = mine.filter((x) => x.status !== "cancelled");
        const used = mine.filter((x) => x.status === "checked_in").length;
        const first = liveT[0];
        return (
          <section key={b.id} id={`b-${b.id}`} className={`card space-y-3 scroll-mt-20 ${b.cancelled_at ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="me-auto">
                <h3 className="font-semibold">
                  {b.host_id ? hostName.get(b.host_id) : b.label.split(" · ")[0]}{" "}
                  <span className="pill ltr">
                    {t(lang, "numbers")} {pad3(b.serial_from)}–{pad3(b.serial_to)}
                  </span>
                  {b.cancelled_at && <span className="pill pill-red ms-1">{t(lang, "cancelled")}</span>}
                </h3>
                <p className="text-sm text-muted">
                  {screenName.get(b.screening_id)} · {liveT.length} {t(lang, "tickets")}
                  {used > 0 && ` · ${used} ${t(lang, "checkedIn")}`}
                  {b.seats_spec && <span className="ltr"> · {b.seats_spec}</span>} · {fmt(b.created_at, ev.time_zone, lang, false)}
                </p>
              </div>
              {liveT.length > 0 && (
                <a className="btn btn-sm btn-primary" href={`/admin/events/${ev.id}/batches/${b.id}/zip`}>
                  {t(lang, "downloadZip")}
                </a>
              )}
              {edit && !b.cancelled_at && (
                <form action={cancelBatch}>
                  <input type="hidden" name="event_id" value={ev.id} />
                  <input type="hidden" name="batch_id" value={b.id} />
                  <ConfirmButton label={t(lang, "cancelBatch")} question={t(lang, "cancelBatchHelp")} className="btn btn-sm btn-danger" />
                </form>
              )}
            </div>
            {liveT.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm text-brand">
                  {liveT.length} {t(lang, "tickets")}
                  {first && ` · ${first.seats?.label ?? ""}${liveT.length > 1 && liveT[liveT.length - 1].seats ? `–${liveT[liveT.length - 1].seats!.label}` : ""}`}
                </summary>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {liveT.map((x) => (
                    <a
                      key={x.id}
                      href={`/admin/events/${ev.id}/ticket-image/${x.id}`}
                      target="_blank"
                      rel="noopener"
                      className={`rounded-lg border px-2 py-1.5 text-sm ltr hover:border-brand ${x.status === "checked_in" ? "border-green-400 bg-green-50" : "border-line"}`}
                    >
                      <span className="font-mono">Nº {x.serial != null ? pad3(x.serial) : "—"}</span>
                      {x.seats && <span className="ms-2 font-semibold">{x.seats.label}</span>}
                    </a>
                  ))}
                </div>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
