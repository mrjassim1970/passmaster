import Link from "next/link";
import type { Metadata } from "next";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { eventMedia } from "@/lib/site";
import { db } from "@/lib/supabase";
import { clientIp, getLang, hasLangCookie, rateLimit, type EventRow } from "@/lib/server";
import { dir, t, type Key } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { sha256hex } from "@/lib/crypto";
import { guestLinkUrl, type Guest } from "@/lib/tickets";
import { ConfirmButton, CopyButton } from "@/components/client";
import { Flash, LangToggle } from "@/components/server";
import { hostAddGuest, hostRemoveGuest } from "./actions";
import { Logo } from "@/components/brand";

export const metadata: Metadata = { title: "Guest list · PassMaster", robots: { index: false } };

type Host = { id: string; event_id: string; name: string; quota: number; language: "en" | "ar" };

export default async function HostPage({ params, searchParams }: PageProps<"/h/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const host = /^[A-Za-z0-9_-]{22}$/.test(token)
    ? ((await db().from("hosts").select("id, event_id, name, quota, language").eq("link_token_hash", sha256hex(token)).maybeSingle()).data as Host | null)
    : null;
  if (!host) {
    await rateLimit(`h:${await clientIp()}`, 30, 60);
    const lang = await getLang();
    return <main className="flex-1 flex items-center justify-center p-6 text-center">{t(lang, "linkInvalid")}</main>;
  }
  const lang = (await hasLangCookie()) ? await getLang() : host.language;
  const ev = (await db().from("events").select("*").eq("id", host.event_id).single()).data as EventRow;
  const guests = ((await db().from("guests").select("*").eq("host_id", host.id).is("deleted_at", null).order("created_at")).data ?? []) as Guest[];
  const tickets = ((await db().from("tickets").select("guest_id, status").in("guest_id", guests.map((g) => g.id)).neq("status", "cancelled")).data ?? []) as {
    guest_id: string; status: string;
  }[];
  const used = guests.reduce((a, g) => a + g.quantity, 0);
  const left = host.quota - used;
  const open = ev.status === "active" && ev.hosts_can_edit;
  const media = await eventMedia(ev.id);
  const hero = media.banner ?? media.poster;
  const flashKey =(v: unknown) => (typeof v === "string" && v ? `k:${v}` : undefined);

  return (
    <main dir={dir(lang)} lang={lang} className="flex-1">
      <div className="max-w-2xl mx-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-bold">
            <Link href="/" aria-label="PassMaster home"><Logo lang={lang} tone="dark" size={30} /></Link>
          </span>
          <LangToggle lang={lang} />
        </div>
        {hero && (
          <div className="relative aspect-[21/9] overflow-hidden rounded-2xl">
            <Image src={mediaUrl(hero.path)} alt="" fill preload sizes="672px" className="object-cover" />
          </div>
        )}
        <div className="card">
          <h1 className="text-xl font-bold">{ev.name}</h1>
          <p className="text-sm text-muted">
            {ev.venue} · {fmt(ev.starts_at, ev.time_zone, lang)}
          </p>
          <p className="mt-2 font-medium">{host.name}</p>
          <div className="flex gap-4 mt-2 text-sm">
            <span>
              {t(lang, "allowance")}: <b>{host.quota}</b>
            </span>
            <span>
              {t(lang, "used")}: <b>{used}</b>
            </span>
            <span>
              {t(lang, "remaining")}: <b className={left <= 0 ? "text-brand" : ""}>{left}</b>
            </span>
          </div>
          {ev.status === "active" && tickets.some((x) => x.status === "active") && (
            <a href={`/h/${token}/zip`} className="btn btn-primary btn-sm mt-3">
              {t(lang, "downloadTicketImages")}
            </a>
          )}
        </div>
        <Flash lang={lang} msg={flashKey(sp.msg)} err={flashKey(sp.err as Key)} />
        {open ? (
          left > 0 && (
            <form action={hostAddGuest} className="card grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <p className="col-span-full text-sm text-muted">{t(lang, "hostIntro")}</p>
              <input type="hidden" name="token" value={token} />
              <label className="col-span-2">
                <span className="label">{t(lang, "name")}</span>
                <input className="input" name="name" required maxLength={120} />
              </label>
              <label>
                <span className="label">{t(lang, "phone")}</span>
                <input className="input ltr" name="phone" type="tel" maxLength={30} />
              </label>
              <label>
                <span className="label">{t(lang, "quantity")}</span>
                <select className="input" name="quantity" defaultValue="1">
                  {Array.from({ length: Math.min(left, 10) }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">{t(lang, "language")}</span>
                <select className="input" name="language" defaultValue={lang}>
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </label>
              <button className="btn btn-primary col-span-full sm:col-span-1" type="submit">
                {t(lang, "add")}
              </button>
            </form>
          )
        ) : (
          <p className="card text-sm text-amber-700">{t(lang, "editingClosed")}</p>
        )}
        <div className="card p-0">
          <table className="list">
            <tbody>
              {guests.length === 0 && (
                <tr>
                  <td className="text-muted">{t(lang, "emptyList")}</td>
                </tr>
              )}
              {guests.map((g) => {
                const mine = tickets.filter((x) => x.guest_id === g.id);
                const inside = mine.some((x) => x.status === "checked_in");
                const url = guestLinkUrl(g.id, g.link_version);
                return (
                  <tr key={g.id}>
                    <td>
                      <div className="font-medium">{g.name}</div>
                      <div className="text-xs text-muted ltr">{g.phone}</div>
                    </td>
                    <td>×{g.quantity}</td>
                    <td className="whitespace-nowrap">
                      {mine.length > 0 ? (
                        <span className="flex gap-1 flex-wrap">
                          <CopyButton text={url} label={t(lang, "copyLink")} done={t(lang, "copied")} />
                          <CopyButton text={t(g.language, "guestMessage", { name: g.name, event: ev.name, link: url })} label="WhatsApp" done={t(lang, "copied")} />
                          {g.phone && (
                            <a
                              className="btn btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={`https://wa.me/${g.phone.replace(/\D/g, "")}?text=${encodeURIComponent(t(g.language, "guestMessage", { name: g.name, event: ev.name, link: url }))}`}
                            >
                              {t(lang, "openWhatsApp")}
                            </a>
                          )}
                        </span>
                      ) : (
                        <span className="text-xs text-muted">{t(lang, "ticketsReleasedLater")}</span>
                      )}
                    </td>
                    <td>
                      {inside ? (
                        <span className="pill pill-green">{t(lang, "checkedIn")}</span>
                      ) : (
                        open && (
                          <form action={hostRemoveGuest}>
                            <input type="hidden" name="token" value={token} />
                            <input type="hidden" name="guest_id" value={g.id} />
                            <ConfirmButton className="btn btn-sm btn-danger" label={t(lang, "remove")} question={`${t(lang, "remove")} ${g.name}?`} />
                          </form>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
