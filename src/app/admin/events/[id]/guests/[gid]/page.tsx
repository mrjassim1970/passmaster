import Link from "next/link";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { ConfirmButton, CopyButton } from "@/components/client";
import { CategorySelect } from "@/components/category-select";
import { Field, Flash, StatusPill } from "@/components/server";
import { guestLinkUrl, type Guest, type Screening, type Ticket } from "@/lib/tickets";
import {
  cancelTicket,
  changeSeat,
  deleteGuest,
  issueGuestTickets,
  newGuestLink,
  reissueTicket,
  setPlusOne,
  undoCheckin,
  updateGuest,
} from "../../../../actions";

export default async function GuestPage({ params, searchParams }: PageProps<"/admin/events/[id]/guests/[gid]">) {
  const { id, gid } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const g = (await db().from("guests").select("*").eq("id", gid).eq("event_id", ev.id).is("deleted_at", null).maybeSingle()).data as Guest | null;
  if (!g) redirect(`/admin/events/${ev.id}/guests`);
  const [tickets, hosts, screenings] = await Promise.all([
    db().from("tickets").select("*, seats(label), gates:checked_in_gate(name)").eq("guest_id", g.id).order("idx"),
    db().from("hosts").select("id,name").eq("event_id", ev.id).order("name"),
    db().from("screenings").select("*").eq("event_id", ev.id).order("sort"),
  ]);
  const T = must(tickets) as (Ticket & { seats: { label: string } | null; gates: { name: string } | null })[];
  const H = must(hosts) as { id: string; name: string }[];
  const S = must(screenings) as Screening[];
  const url = guestLinkUrl(g.id, g.link_version);
  const hidden = (
    <>
      <input type="hidden" name="event_id" value={ev.id} />
      <input type="hidden" name="guest_id" value={g.id} />
    </>
  );

  return (
    <div className="space-y-4">
      <Link href={`/admin/events/${ev.id}/guests`} className="text-sm text-muted">
        ← {t(lang, "back")}
      </Link>
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="card flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold me-auto">{g.name}</h2>
        <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">
          {t(lang, "open")}
        </a>
        <CopyButton text={url} label={t(lang, "copyLink")} done={t(lang, "copied")} />
        <CopyButton text={t(g.language, "guestMessage", { name: g.name, event: ev.name, link: url })} label={t(lang, "copyWhatsApp")} done={t(lang, "copied")} />
        {edit && (
          <form action={newGuestLink}>
            {hidden}
            <ConfirmButton label={t(lang, "newLink")} question={t(lang, "newLink") + "?"} />
          </form>
        )}
      </div>

      <section className="card space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold me-auto">{t(lang, "tickets")}</h3>
          {edit && T.filter((x) => x.status !== "cancelled").length < g.quantity && (
            <form action={issueGuestTickets}>
              {hidden}
              <button className="btn btn-primary btn-sm" type="submit">
                {t(lang, "issueTickets")}
              </button>
            </form>
          )}
        </div>
        {T.length === 0 && <p className="text-muted text-sm">{t(lang, "noTicketsYet")}</p>}
        {T.map((tk) => (
          <div key={tk.id} className="border border-line rounded-lg p-3 grid md:grid-cols-[1fr_auto] gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="font-mono ltr">{tk.reference}</span>
                <StatusPill lang={lang} status={tk.status} />
                <span className="text-sm">
                  {t(lang, "seat")}: <b className="ltr">{tk.seats?.label ?? "–"}</b>
                </span>
                {tk.token_version > 1 && <span className="text-xs text-muted">v{tk.token_version}</span>}
              </div>
              {tk.idx > 1 && (
                <div className="text-sm text-muted">{tk.plus_one_name || t(lang, "guestOf", { name: g.name })}</div>
              )}
              {tk.checked_in_at && (
                <div className="text-xs text-muted">
                  {t(lang, "checkedIn")}: {fmt(tk.checked_in_at, ev.time_zone, lang)} {tk.gates?.name}
                </div>
              )}
            </div>
            {edit && (
              <div className="flex flex-wrap gap-2 items-start">
                {tk.idx > 1 && (
                  <form action={setPlusOne} className="flex gap-1">
                    <input type="hidden" name="event_id" value={ev.id} />
                    <input type="hidden" name="ticket_id" value={tk.id} />
                    <input className="input w-36 py-1 text-sm" name="plus_one_name" defaultValue={tk.plus_one_name ?? ""} placeholder={t(lang, "plusOneName")} />
                    <button className="btn btn-sm">{t(lang, "save")}</button>
                  </form>
                )}
                {tk.status === "active" && (
                  <form action={changeSeat} className="flex gap-1">
                    <input type="hidden" name="event_id" value={ev.id} />
                    <input type="hidden" name="ticket_id" value={tk.id} />
                    <input className="input w-20 py-1 text-sm ltr" name="seat_label" defaultValue={tk.seats?.label ?? ""} placeholder="F12" />
                    <button className="btn btn-sm">{t(lang, "changeSeat")}</button>
                  </form>
                )}
                {tk.status === "active" && (
                  <form action={cancelTicket}>
                    <input type="hidden" name="event_id" value={ev.id} />
                    <input type="hidden" name="ticket_id" value={tk.id} />
                    <ConfirmButton className="btn btn-sm btn-danger" label={t(lang, "cancel")} question={`${t(lang, "cancel")} ${tk.reference}?`} />
                  </form>
                )}
                {tk.status !== "checked_in" && (
                  <form action={reissueTicket}>
                    <input type="hidden" name="event_id" value={ev.id} />
                    <input type="hidden" name="ticket_id" value={tk.id} />
                    <ConfirmButton label={t(lang, "reissue")} question={`${t(lang, "reissue")} ${tk.reference}?`} />
                  </form>
                )}
                {tk.status === "checked_in" && (
                  <form action={undoCheckin} className="flex gap-1">
                    <input type="hidden" name="event_id" value={ev.id} />
                    <input type="hidden" name="ticket_id" value={tk.id} />
                    <input className="input w-40 py-1 text-sm" name="reason" required placeholder={t(lang, "reason")} />
                    <button className="btn btn-sm">{t(lang, "undoCheckin")}</button>
                  </form>
                )}
              </div>
            )}
          </div>
        ))}
      </section>

      <form action={updateGuest} className="card grid sm:grid-cols-3 gap-2">
        {hidden}
        <Field label={t(lang, "name")}>
          <input className="input" name="name" defaultValue={g.name} required />
        </Field>
        <Field label={t(lang, "phone")}>
          <input className="input ltr" name="phone" defaultValue={g.phone ?? ""} />
        </Field>
        <Field label={t(lang, "email")}>
          <input className="input ltr" name="email" type="email" defaultValue={g.email ?? ""} />
        </Field>
        <Field label={t(lang, "company")}>
          <input className="input" name="company" defaultValue={g.company ?? ""} />
        </Field>
        <Field label={t(lang, "category")}>
          <CategorySelect eventId={ev.id} value={g.category} />
        </Field>
        <Field label={t(lang, "zone")}>
          <input className="input" name="zone" defaultValue={g.zone ?? ""} />
        </Field>
        <Field label={t(lang, "quantity")}>
          <input className="input" name="quantity" type="number" min={1} max={50} defaultValue={g.quantity} />
        </Field>
        <Field label={t(lang, "host")}>
          <select className="input" name="host_id" defaultValue={g.host_id ?? ""}>
            <option value="">{t(lang, "none")}</option>
            {H.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t(lang, "screening")}>
          <select className="input" name="screening_id" defaultValue={g.screening_id ?? S[0]?.id}>
            {S.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t(lang, "language")}>
          <select className="input" name="language" defaultValue={g.language}>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </Field>
        <Field label="Notes">
          <input className="input" name="notes" defaultValue={g.notes ?? ""} />
        </Field>
        {edit && (
          <div className="flex items-end gap-2">
            <button className="btn btn-primary" type="submit">
              {t(lang, "save")}
            </button>
          </div>
        )}
      </form>
      {edit && (
        <form action={deleteGuest}>
          {hidden}
          <ConfirmButton className="btn btn-danger" label={t(lang, "delete")} question={`${t(lang, "delete")} ${g.name}?`} />
        </form>
      )}
    </div>
  );
}
