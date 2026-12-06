import type { Metadata } from "next";
import { getLang } from "@/lib/server";
import { content } from "@/lib/site-content";
import { nextEvent, safeUrl } from "@/lib/site";
import { fmt } from "@/lib/time";
import { PageHero, VenueBadge } from "@/components/site";

export const metadata: Metadata = { title: "Information · PassMaster" };

export default async function InfoPage() {
  const lang = await getLang();
  const c = content(lang);
  const ev = await nextEvent();
  const map = safeUrl(ev?.map_url ?? null);
  const notes = lang === "ar" ? ev?.notes_ar || ev?.notes : ev?.notes || ev?.notes_ar;

  return (
    <main>
      <PageHero eyebrow={ev ? ev.movie_title || ev.name : undefined} title={c.info.title} sub={c.info.sub} />

      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-16 md:grid-cols-2">
        <div className="site-card space-y-3">
          <div className="site-eyebrow">{c.info.venue}</div>
          {ev?.media.venue && <VenueBadge item={ev.media.venue} label={c.home.hostedAt} name={ev.venue} />}
          <div className="text-xl font-semibold">{ev?.venue ?? c.info.tbc}</div>
          {ev?.address && <div className="text-white/65">{ev.address}</div>}
          {map && (
            <a href={map} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ghost">
              {c.info.map} ↗
            </a>
          )}
        </div>
        <div className="site-card space-y-3">
          <div className="site-eyebrow">{c.info.when}</div>
          <div className="text-xl font-semibold">{ev?.starts_at ? fmt(ev.starts_at, ev.time_zone, lang) : c.info.tbc}</div>
          {ev?.doors_open && (
            <div className="text-white/65">
              {c.info.doors}: {fmt(ev.doors_open, ev.time_zone, lang, false)}
            </div>
          )}
        </div>
        <div className="site-card space-y-2">
          <div className="site-eyebrow">{c.info.doors}</div>
          <p className="text-white/75">{c.info.doorsText}</p>
        </div>
        <div className="site-card space-y-2">
          <div className="site-eyebrow">{c.info.bring}</div>
          <p className="text-white/75">{c.info.bringText}</p>
        </div>
        {notes && <div className="site-card md:col-span-2 whitespace-pre-line text-white/80">{notes}</div>}
      </section>

      <section className="border-t border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 className="mb-6 text-2xl font-bold">{c.info.faqTitle}</h2>
          <div className="space-y-3">
            {c.info.faq.map(([q, a]) => (
              <details key={q} className="site-card group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span className="text-gold transition group-open:rotate-45 text-xl leading-none">+</span>
                </summary>
                <p className="mt-3 text-white/70">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
