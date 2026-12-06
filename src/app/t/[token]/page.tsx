import Link from "next/link";
import type { Metadata } from "next";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { eventMedia } from "@/lib/site";
import { db } from "@/lib/supabase";
import { clientIp, getLang, hasLangCookie, rateLimit, type EventRow } from "@/lib/server";
import { dir, t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { sha256hex } from "@/lib/crypto";
import { qrString, qrSvg, type Guest, type Ticket } from "@/lib/tickets";
import { QrView, Refresher } from "@/components/client";
import { LangToggle } from "@/components/server";
import { Logo } from "@/components/brand";

export const metadata: Metadata = { title: "Your ticket · PassMaster", robots: { index: false } };

type T = Ticket & { seats: { label: string; zone: string } | null; screenings: { name: string; starts_at: string | null; seating_mode: string } | null };

export default async function GuestTicketPage({ params }: PageProps<"/t/[token]">) {
  const { token } = await params;
  const guest = /^[A-Za-z0-9_-]{22}$/.test(token)
    ? ((await db().from("guests").select("*").eq("link_token_hash", sha256hex(token)).is("deleted_at", null).maybeSingle()).data as Guest | null)
    : null;
  if (!guest) {
    // only failed lookups count toward the limit, so a full foyer on one Wi-Fi is never blocked
    await rateLimit(`t:${await clientIp()}`, 30, 60);
    const lang = await getLang();
    return <main className="flex-1 flex items-center justify-center p-6 text-center">{t(lang, "linkInvalid")}</main>;
  }
  const lang = (await hasLangCookie()) ? await getLang() : guest.language;
  const ev = (await db().from("events").select("*").eq("id", guest.event_id).single()).data as EventRow;
  const tickets = ((await db().from("tickets").select("*, seats(label, zone), screenings(name, starts_at, seating_mode)").eq("guest_id", guest.id).order("idx")).data ?? []) as T[];
  const shown = tickets.filter((x) => x.status !== "cancelled" || tickets.every((y) => y.status === "cancelled"));
  const notes = lang === "ar" ? ev.notes_ar || ev.notes : ev.notes || ev.notes_ar;
  const media = await eventMedia(ev.id);
  const hero = media.banner ?? media.poster;

  const cards = await Promise.all(
    shown.map(async (tk) => ({ tk, svg: tk.status === "cancelled" || ev.status === "closed" ? null : await qrSvg(qrString(ev, tk)) })),
  );

  return (
    <main dir={dir(lang)} lang={lang} className="flex-1 bg-[#16161a] text-white">
      <Refresher seconds={10} />
      <div className="max-w-md mx-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-bold">
            <Link href="/" aria-label="PassMaster home"><Logo lang={lang} tone="light" size={30} /></Link>
          </span>
          <LangToggle lang={lang} className="btn btn-sm btn-ghost" />
        </div>
        {hero && (
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10">
            <Image src={mediaUrl(hero.path)} alt="" fill preload sizes="448px" className="object-cover" />
            {media.logo && (
              <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
                <Image src={mediaUrl(media.logo.path)} alt="" width={media.logo.width ?? 600} height={media.logo.height ?? 300} sizes="240px" className="h-auto max-h-20 w-auto max-w-[70%]" />
              </div>
            )}
          </div>
        )}
        <div>
          <h1 className="text-2xl font-bold">{ev.name}</h1>
          <p className="text-white/70 text-sm">
            {ev.venue}
            {ev.starts_at && <> · {fmt(ev.starts_at, ev.time_zone, lang)}</>}
          </p>
          {ev.map_url && (
            <a href={ev.map_url} className="text-sm underline text-white/80" target="_blank" rel="noreferrer">
              {t(lang, "map")}
            </a>
          )}
        </div>
        <h2 className="text-lg font-semibold">
          {t(lang, "yourTickets")} · {guest.name}
        </h2>
        {cards.length === 0 && <p className="text-white/70">{t(lang, "ticketsComingSoon")}</p>}
        {cards.map(({ tk, svg }) => {
          const label = tk.idx > 1 ? tk.plus_one_name || t(lang, "guestOf", { name: guest.name }) : guest.name;
          const seated = tk.screenings?.seating_mode !== "free";
          return (
            <div key={tk.id} className="bg-white text-[#16161a] rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{label}</div>
                  <div className="text-xs text-muted">
                    {tk.screenings?.name}
                    {tk.screenings?.starts_at && <> · {fmt(tk.screenings.starts_at, ev.time_zone, lang, false)}</>}
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-xs text-muted">{seated ? t(lang, "seat") : t(lang, "zone")}</div>
                  <div className="text-3xl font-bold ltr">{seated ? (tk.seats?.label ?? "—") : (guest.zone ?? t(lang, "freeSeating"))}</div>
                </div>
              </div>
              <div className="text-center">
                {tk.status === "checked_in" ? (
                  <span className="pill pill-green">{t(lang, "checkedIn")}</span>
                ) : tk.status === "cancelled" ? (
                  <span className="pill pill-red">{t(lang, "cancelled")}</span>
                ) : (
                  <span className="pill pill-blue">{t(lang, "valid")}</span>
                )}
              </div>
              {svg && tk.status === "active" && <QrView svg={svg} hint={t(lang, "showFull")} />}
              {svg && tk.status === "active" && (
                <a href={`/t/${token}/image/${tk.id}?download`} className="btn btn-sm w-full justify-center">
                  {t(lang, "saveTicketImage")}
                </a>
              )}
              <div className="flex justify-between text-xs text-muted">
                <span className="ltr font-mono">{tk.reference}</span>
                <span>{guest.category !== "General" ? guest.category : ""}</span>
              </div>
            </div>
          );
        })}
        {cards.some((c) => c.tk.status === "active") && <p className="text-xs text-white/60">{t(lang, "brightness")}</p>}
        {notes && <p className="whitespace-pre-line text-sm text-white/80 bg-white/5 rounded-xl p-3">{notes}</p>}
        <p className="text-[11px] text-white/40">{t(lang, "privacy")}</p>
      </div>
    </main>
  );
}
