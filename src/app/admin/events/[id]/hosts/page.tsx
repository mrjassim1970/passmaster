import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { ConfirmButton, CopyButton } from "@/components/client";
import { CategorySelect } from "@/components/category-select";
import { Field, Flash } from "@/components/server";
import { hostLinkUrl, type Screening } from "@/lib/tickets";
import { addHost, newHostLink, updateHost } from "../../../actions";

type Host = {
  id: string; name: string; contact: string | null; quota: number; category: string; zone: string | null;
  screening_id: string | null; language: "en" | "ar"; link_version: number;
};

export default async function HostsPage({ params, searchParams }: PageProps<"/admin/events/[id]/hosts">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const [hosts, guests, screenings] = await Promise.all([
    db().from("hosts").select("*").eq("event_id", ev.id).order("created_at"),
    db().from("guests").select("host_id,quantity").eq("event_id", ev.id).is("deleted_at", null).not("host_id", "is", null),
    db().from("screenings").select("*").eq("event_id", ev.id).order("sort"),
  ]);
  const H = must(hosts) as Host[];
  const used = new Map<string, number>();
  for (const g of must(guests) as { host_id: string; quantity: number }[]) used.set(g.host_id, (used.get(g.host_id) ?? 0) + g.quantity);
  const S = must(screenings) as Screening[];

  const fields = (h?: Host) => (
    <>
      <Field label={t(lang, "name")}>
        <input className="input" name="name" defaultValue={h?.name ?? ""} required />
      </Field>
      <Field label={t(lang, "phone")}>
        <input className="input ltr" name="contact" defaultValue={h?.contact ?? ""} />
      </Field>
      <Field label={t(lang, "quota")}>
        <input className="input" name="quota" type="number" min={0} defaultValue={h?.quota ?? 20} />
      </Field>
      <Field label={t(lang, "category")}>
        <CategorySelect eventId={ev.id} value={h?.category ?? "Sponsor"} />
      </Field>
      <Field label={t(lang, "zone")}>
        <input className="input" name="zone" defaultValue={h?.zone ?? ""} />
      </Field>
      <Field label={t(lang, "screening")}>
        <select className="input" name="screening_id" defaultValue={h?.screening_id ?? ""}>
          <option value="">{S[0]?.name ?? "—"}</option>
          {S.slice(1).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t(lang, "language")}>
        <select className="input" name="language" defaultValue={h?.language ?? "en"}>
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </Field>
    </>
  );

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      {!ev.hosts_can_edit && <p className="text-sm text-amber-700">{t(lang, "editingClosed")}</p>}
      {H.length === 0 && <p className="text-muted">{t(lang, "emptyList")}</p>}
      {H.map((h) => {
        const url = hostLinkUrl(h.id, h.link_version);
        const u = used.get(h.id) ?? 0;
        return (
          <div key={h.id} className="card space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold me-auto">{h.name}</h3>
              <span className={`pill ${u > h.quota ? "pill-red" : u === h.quota ? "pill-green" : ""}`}>
                {t(lang, "used")} {u} / {h.quota}
              </span>
              <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">
                {t(lang, "open")}
              </a>
              <CopyButton text={url} label={t(lang, "copyLink")} done={t(lang, "copied")} />
              <CopyButton text={t(h.language, "hostMessage", { name: h.name, event: ev.name, link: url })} label="WhatsApp" done={t(lang, "copied")} />
              {edit && (
                <form action={newHostLink}>
                  <input type="hidden" name="event_id" value={ev.id} />
                  <input type="hidden" name="host_id" value={h.id} />
                  <ConfirmButton label={t(lang, "newLink")} question={t(lang, "newLink") + "?"} />
                </form>
              )}
            </div>
            {edit && (
              <details>
                <summary className="text-sm text-muted cursor-pointer">{t(lang, "edit")}</summary>
                <form action={updateHost} className="grid sm:grid-cols-4 gap-2 mt-2">
                  <input type="hidden" name="event_id" value={ev.id} />
                  <input type="hidden" name="host_id" value={h.id} />
                  {fields(h)}
                  <div className="flex items-end">
                    <button className="btn btn-sm" type="submit">
                      {t(lang, "save")}
                    </button>
                  </div>
                </form>
              </details>
            )}
          </div>
        );
      })}
      {edit && (
        <form action={addHost} className="card grid sm:grid-cols-4 gap-2">
          <h2 className="font-semibold sm:col-span-4">{t(lang, "addHost")}</h2>
          <input type="hidden" name="event_id" value={ev.id} />
          {fields()}
          <div className="flex items-end">
            <button className="btn btn-primary" type="submit">
              {t(lang, "add")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
