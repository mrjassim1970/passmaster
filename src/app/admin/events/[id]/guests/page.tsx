import Link from "next/link";
import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { CopyButton } from "@/components/client";
import { CategorySelect } from "@/components/category-select";
import { Field, Flash } from "@/components/server";
import { guestLinkUrl, type Guest, type Screening, type Ticket } from "@/lib/tickets";
import { addGuest, allocate, importGuests, issueAllTickets } from "../../../actions";

export default async function GuestsPage({ params, searchParams }: PageProps<"/admin/events/[id]/guests">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const q = String(sp.q ?? "").trim().toLowerCase();

  const [guests, tickets, hosts, screenings, seats] = await Promise.all([
    db().from("guests").select("*").eq("event_id", ev.id).is("deleted_at", null).order("created_at"),
    db().from("tickets").select("id,guest_id,seat_id,status,reference,idx").eq("event_id", ev.id).neq("status", "cancelled"),
    db().from("hosts").select("id,name,quota").eq("event_id", ev.id).order("name"),
    db().from("screenings").select("*").eq("event_id", ev.id).order("sort").order("created_at"),
    db().from("seats").select("id,label").in("screening_id", (await db().from("screenings").select("id").eq("event_id", ev.id)).data?.map((x) => x.id) ?? []),
  ]);
  const G = (must(guests) as Guest[]).filter((g) => !q || g.name.toLowerCase().includes(q) || (g.phone ?? "").includes(q) || (g.company ?? "").toLowerCase().includes(q));
  const T = must(tickets) as Ticket[];
  const H = must(hosts) as { id: string; name: string; quota: number }[];
  const S = must(screenings) as Screening[];
  const seatLabel = new Map((must(seats) as { id: string; label: string }[]).map((s) => [s.id, s.label]));
  const hostName = new Map(H.map((h) => [h.id, h.name]));
  const scName = new Map(S.map((s) => [s.id, s.name]));
  const totalTickets = (must(guests) as Guest[]).reduce((a, g) => a + g.quantity, 0);

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="flex flex-wrap gap-2 items-center">
        <form className="flex gap-2">
          <input className="input w-56" name="q" defaultValue={q} placeholder={t(lang, "search")} />
        </form>
        <span className="text-sm text-muted">
          {(must(guests) as Guest[]).length} {t(lang, "guests")} · {totalTickets} {t(lang, "tickets")} · {T.length} {t(lang, "issued")}
        </span>
        {edit && (
          <div className="ms-auto flex flex-wrap gap-2">
            <form action={issueAllTickets}>
              <input type="hidden" name="event_id" value={ev.id} />
              <button className="btn btn-primary" type="submit">
                {t(lang, "issueAll")}
              </button>
            </form>
            {S.filter((s) => s.seating_mode === "seated").map((s) => (
              <form key={s.id} action={allocate}>
                <input type="hidden" name="event_id" value={ev.id} />
                <input type="hidden" name="screening_id" value={s.id} />
                <button className="btn" type="submit">
                  {t(lang, "allocate")} · {s.name}
                </button>
              </form>
            ))}
            <a className="btn" href={`/admin/events/${ev.id}/export`}>
              {t(lang, "exportCsv")}
            </a>
          </div>
        )}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="list">
          <thead>
            <tr>
              <th>{t(lang, "name")}</th>
              <th>{t(lang, "category")}</th>
              <th>{t(lang, "host")}</th>
              <th>{t(lang, "screening")}</th>
              <th>{t(lang, "tickets")}</th>
              <th>{t(lang, "guestLink")}</th>
            </tr>
          </thead>
          <tbody>
            {G.map((g) => {
              const mine = T.filter((x) => x.guest_id === g.id).sort((a, b) => a.idx - b.idx);
              const url = guestLinkUrl(g.id, g.link_version);
              const msg = t(g.language, "guestMessage", { name: g.name, event: ev.name, link: url });
              return (
                <tr key={g.id}>
                  <td>
                    <Link href={`/admin/events/${ev.id}/guests/${g.id}`} className="font-medium hover:text-brand">
                      {g.name}
                    </Link>
                    <div className="text-xs text-muted ltr">{[g.phone, g.company].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>
                    <span className="pill">{g.category}</span>
                    {g.zone && <span className="text-xs text-muted"> · {g.zone}</span>}
                  </td>
                  <td>{g.host_id ? hostName.get(g.host_id) : ""}</td>
                  <td>{scName.get(g.screening_id ?? "") ?? S[0]?.name}</td>
                  <td>
                    <span className={mine.length < g.quantity ? "text-amber-700" : ""}>
                      {mine.length}/{g.quantity}
                    </span>{" "}
                    <span className="text-xs text-muted ltr">
                      {mine.map((x) => (x.seat_id ? seatLabel.get(x.seat_id) : "–") + (x.status === "checked_in" ? "✓" : "")).join(" ")}
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    {mine.length > 0 && (
                      <span className="flex gap-1">
                        <CopyButton text={url} label={t(lang, "copyLink")} done={t(lang, "copied")} />
                        <CopyButton text={msg} label="WhatsApp" done={t(lang, "copied")} />
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {G.length === 0 && (
              <tr>
                <td colSpan={6} className="text-muted">
                  {t(lang, "emptyList")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {edit && (
        <div className="grid md:grid-cols-2 gap-4">
          <form action={addGuest} className="card grid grid-cols-2 gap-2">
            <h2 className="font-semibold col-span-2">{t(lang, "addGuest")}</h2>
            <input type="hidden" name="event_id" value={ev.id} />
            <Field label={t(lang, "name")}>
              <input className="input" name="name" required />
            </Field>
            <Field label={t(lang, "phone")}>
              <input className="input ltr" name="phone" type="tel" />
            </Field>
            <Field label={t(lang, "company")}>
              <input className="input" name="company" />
            </Field>
            <Field label={t(lang, "quantity")}>
              <input className="input" name="quantity" type="number" min={1} max={50} defaultValue={1} />
            </Field>
            <Field label={t(lang, "category")} help={t(lang, "categoryHelp")}>
              <CategorySelect eventId={ev.id} />
            </Field>
            <Field label={t(lang, "zone")} help={t(lang, "zoneHelp")}>
              <input className="input" name="zone" />
            </Field>
            <Field label={t(lang, "host")}>
              <select className="input" name="host_id">
                <option value="">{t(lang, "none")}</option>
                {H.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, "screening")}>
              <select className="input" name="screening_id">
                {S.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, "language")}>
              <select className="input" name="language" defaultValue={lang}>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </Field>
            <div className="flex items-end">
              <button className="btn btn-primary" type="submit">
                {t(lang, "add")}
              </button>
            </div>
            <datalist id="cats">
              <option value="VIP" />
              <option value="Press" />
              <option value="Sponsor" />
              <option value="General" />
            </datalist>
          </form>
          <form action={importGuests} className="card space-y-2">
            <h2 className="font-semibold">{t(lang, "importCsv")}</h2>
            <input type="hidden" name="event_id" value={ev.id} />
            <p className="text-xs text-muted">{t(lang, "importHelp")}</p>
            <textarea className="input ltr font-mono text-xs" name="csv" rows={8} placeholder={"name,phone,company,category,quantity,host\nSara Ali,99887766,KIB,VIP,2,"} />
            <button className="btn" type="submit">
              {t(lang, "import")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
