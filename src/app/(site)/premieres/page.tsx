import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { getLang } from "@/lib/server";
import { siteContent } from "@/lib/site-settings";
import { upcomingEvents } from "@/lib/site";
import { fmt } from "@/lib/time";
import { PageHero } from "@/components/site";
import { Mark } from "@/components/brand";

export const metadata: Metadata = { title: "Events · PassMaster" };

export default async function PremieresPage() {
  const lang = await getLang();
  const { c, show } = await siteContent(lang);
  const events = await upcomingEvents();
  const films = c.premieres.films;

  return (
    <main>
      <PageHero title={c.premieres.title} sub={c.premieres.sub} />

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="mb-6 text-2xl font-bold">{c.premieres.upcoming}</h2>
        {events.length === 0 ? (
          <p className="site-card text-white/60">{c.premieres.none}</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {events.map((e) => (
              <Link key={e.id} href="/info" className="site-card group flex gap-5 transition hover:border-gold/50">
                {e.media.poster ? (
                  <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border border-gold/30">
                    <Image src={mediaUrl(e.media.poster.path)} alt="" fill sizes="96px" className="object-cover" />
                  </div>
                ) : (
                  <div className="flex w-20 shrink-0 flex-col items-center justify-center rounded-xl bg-gold/10 py-3 text-gold">
                    <DateBadge iso={e.starts_at} tz={e.time_zone} lang={lang} />
                  </div>
                )}
                <div className="space-y-1">
                  <div className="text-xl font-semibold group-hover:text-gold ltr">{e.movie_title || e.name}</div>
                  {e.movie_title && e.name !== e.movie_title && <div className="text-sm text-white/70">{e.name}</div>}
                  <div className="text-sm text-white/60">{fmt(e.starts_at, e.time_zone, lang)}</div>
                  {e.venue && <div className="text-sm text-white/60">{e.venue}</div>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Past premieres */}
      {show("past") && (
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="mb-6 space-y-1">
          <h2 className="text-2xl font-bold">{c.premieres.pastTitle}</h2>
          <p className="text-white/60">{c.premieres.pastSub}</p>
        </div>
        <div className="space-y-6">
          {c.premieres.past.map((p) => (
            <article key={p.film} className="site-card grid gap-6 md:grid-cols-[200px_1fr]">
              <div className="relative mx-auto aspect-[522/761] w-40 overflow-hidden rounded-xl border border-gold/30 bg-gradient-to-br from-[#2a2110] via-[#15130d] to-[#0b0b0f] md:w-full">
                {p.poster ? (
                  <Image src={p.poster} alt={p.film} fill sizes="200px" className="object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center"><Mark size={56} /></div>
                )}
              </div>
              <div className="space-y-3">
                <h3 className="text-2xl font-bold ltr">{p.film}</h3>
                <div className="space-y-0.5 text-sm">
                  {p.when && <div className="font-semibold text-gold">{p.when}</div>}
                  <div className="text-white/70">{p.venue}</div>
                  {p.partner && <div className="text-white/50">{p.partner}</div>}
                </div>
                {p.text && <p className="text-white/75">{p.text}</p>}
                {p.photos && <ul className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
                  {p.photos.map(([src, alt]) => (
                    <li key={src} className="relative aspect-square overflow-hidden rounded-lg border border-white/10">
                      <Image src={src} alt={alt} title={alt} fill sizes="(min-width: 640px) 180px, 45vw" className="object-cover" />
                    </li>
                  ))}
                </ul>}
              </div>
            </article>
          ))}
        </div>
      </section>
      )}

      {show("series") && (
      <section className="border-t border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <div className="mb-10 space-y-2">
            <h2 className="text-2xl font-bold sm:text-3xl">{c.premieres.seriesTitle}</h2>
            <p className="text-white/60">{c.premieres.seriesSub}</p>
          </div>
          <ol className="relative space-y-8 border-s border-gold/30 ps-8">
            {films.map(([year, name, text], i) => {
              const current = i === films.length - 1;
              return (
                <li key={year} className="relative">
                  <span
                    className={`absolute -start-[41px] top-1.5 h-4 w-4 rounded-full border-2 ${current ? "border-gold bg-gold" : "border-gold bg-[#0b0b0f]"}`}
                    aria-hidden
                  />
                  <div className={`site-card space-y-2 ${current ? "border-gold/50" : ""}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-2xl font-extrabold text-gold tabular-nums">{year}</span>
                      <span className="text-lg font-semibold ltr">{name}</span>
                      {current && <span className="pill bg-gold/20 text-gold">{c.premieres.youAreHere}</span>}
                    </div>
                    <p className="text-white/70">{text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
      )}
    </main>
  );
}

function DateBadge({ iso, tz, lang }: { iso: string | null; tz: string; lang: "en" | "ar" }) {
  if (!iso) return <span className="text-sm">TBC</span>;
  const d = new Date(iso);
  const loc = lang === "ar" ? "ar-KW" : "en-GB";
  return (
    <>
      <span className="text-3xl font-extrabold leading-none">{new Intl.DateTimeFormat(loc, { timeZone: tz, day: "numeric" }).format(d)}</span>
      <span className="mt-1 text-xs uppercase">{new Intl.DateTimeFormat(loc, { timeZone: tz, month: "short" }).format(d)}</span>
    </>
  );
}
