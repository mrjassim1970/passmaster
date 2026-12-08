import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import { getLang } from "@/lib/server";
import { siteContent } from "@/lib/site-settings";
import { nextEvent, upcomingEvents } from "@/lib/site";
import { pastEvents } from "@/lib/past-events";
import { fmt } from "@/lib/time";
import { Mark } from "@/components/brand";
import { AuthLinkForwarder } from "@/components/client";
import { Countdown } from "@/components/site-client";

/** Link previews (WhatsApp etc.) show the next event's banner, or its poster. */
export async function generateMetadata(): Promise<Metadata> {
  const ev = await nextEvent();
  const img = ev?.media.banner ?? ev?.media.poster;
  const title = ev ? `${ev.movie_title || ev.name} · PassMaster` : "PassMaster";
  const description = "Tickets for concerts, theatre, cinema and premieres in Kuwait";
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "PassMaster",
      type: "website",
      ...(img && { images: [{ url: mediaUrl(img.path), width: img.width ?? undefined, height: img.height ?? undefined }] }),
    },
    twitter: { card: img ? "summary_large_image" : "summary", title, description },
  };
}

export default async function Home() {
  const lang = await getLang();
  const { c, show } = await siteContent(lang);
  const events = await upcomingEvents(12);
  const next = events[0];
  const past = await pastEvents(lang);

  return (
    <main>
      <AuthLinkForwarder />

      {/* Hero: theatre photo */}
      <section className="spotlights relative overflow-hidden">
        <Image src="/home/theater.jpg" alt="" fill preload sizes="100vw" className="object-cover opacity-75" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0f] via-[#0b0b0f]/60 to-[#0b0b0f]/20" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 py-24 md:py-36">
          <div className="max-w-2xl space-y-6">
            <div className="site-eyebrow">{c.home.heroEyebrow}</div>
            <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">{c.home.heroTitle}</h1>
            <p className="max-w-xl text-lg text-white/80">{c.home.heroSub}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a href="#events" className="btn btn-lg btn-primary">{c.home.seeEvents}</a>
              {show("who") && <a href="#services" className="btn btn-lg btn-ghost">{c.home.forOrganisers}</a>}
            </div>
          </div>
        </div>
      </section>

      {/* Event banners */}
      <section id="events" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <h2 className="mb-8 text-3xl font-bold">{c.home.eventsTitle}</h2>
        {events.length === 0 ? (
          <div className="site-card flex flex-wrap items-center gap-5 border-gold/30 bg-gradient-to-br from-[#2a2110] via-[#15130d] to-[#0b0b0f] p-8">
            <Mark size={48} />
            <div className="space-y-1">
              <div className="text-xl font-semibold">{c.home.eventsNone}</div>
              <p className="text-white/65">{c.home.eventsNoneSub}</p>
            </div>
          </div>
        ) : (
          <>
            <ul className="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-3">
              {events.map((e) => {
                const img = e.media.banner ?? e.media.poster;
                return (
                  <li key={e.id} className="w-[85%] shrink-0 snap-start md:w-[calc(50%-10px)]">
                    <Link href="/info" className="group relative block aspect-[16/9] overflow-hidden rounded-2xl border border-white/10 bg-[#141419] transition hover:border-gold/50">
                      {img && <Image src={mediaUrl(img.path)} alt="" fill sizes="(min-width: 768px) 560px, 85vw" className="object-cover transition duration-500 group-hover:scale-105" />}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" aria-hidden />
                      <div className="absolute inset-x-0 bottom-0 space-y-1 p-5">
                        <div className="text-2xl font-bold ltr">{e.movie_title || e.name}</div>
                        <div className="text-sm text-white/75">{fmt(e.starts_at, e.time_zone, lang)}</div>
                        {e.venue && <div className="text-sm text-white/60">{e.venue}</div>}
                        <span className="btn btn-sm btn-primary mt-2">{c.home.details}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {show("countdown") && next?.starts_at && (
              <div className="mt-8 space-y-2">
                <div className="site-eyebrow">{c.home.nextPremiere} · <span className="ltr">{next.movie_title || next.name}</span></div>
                <Countdown iso={next.starts_at} labels={c.home.countdown} />
              </div>
            )}
          </>
        )}
      </section>

      {/* How it works (buyers) */}
      {show("how") && (
        <section className="border-y border-white/10 bg-white/[0.02]">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <div className="mb-10 max-w-xl space-y-2">
              <h2 className="text-3xl font-bold">{c.home.howTitle}</h2>
              <p className="text-white/60">{c.home.howSub}</p>
            </div>
            <ol className="grid gap-5 md:grid-cols-3">
              {c.home.steps.map(([h, p], i) => (
                <li key={h} className="site-card space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gold/15 text-lg font-bold text-gold">{i + 1}</div>
                  <h3 className="text-lg font-semibold">{h}</h3>
                  <p className="text-sm text-white/65">{p}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* Services for organisers */}
      {show("who") && (
        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <div className="mb-10 max-w-xl space-y-2">
            <h2 className="text-3xl font-bold">{c.home.whoTitle}</h2>
            <p className="text-white/60">{c.home.servicesSub}</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
            {c.home.services.map(([h, p]) => (
              <div key={h} className="site-card space-y-2">
                <h3 className="text-lg font-semibold text-gold">{h}</h3>
                <p className="text-sm text-white/65">{p}</p>
              </div>
            ))}
          </div>
          <div className="mt-8">
            <Link href="/login" className="btn btn-lg btn-ghost">{c.home.servicesCta}</Link>
          </div>
        </section>
      )}

      {/* Past events */}
      {show("history") && past.length > 0 && (
        <section className="border-t border-white/10 bg-white/[0.02]">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold">{c.home.historyTitle}</h2>
                <p className="text-white/60">{c.home.historySub}</p>
              </div>
              <Link href="/premieres" className="btn btn-ghost">{c.home.historyCta} →</Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-4">
              {past.map((p) => (
                <Link key={p.id} href="/premieres" className="site-card group space-y-3 transition hover:border-gold/50">
                  <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-gold/30 bg-gradient-to-br from-[#2a2110] via-[#15130d] to-[#0b0b0f]">
                    {p.poster ? (
                      <Image src={p.poster} alt={p.film} fill sizes="(min-width: 768px) 260px, 45vw" className="object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center"><Mark size={56} /></div>
                    )}
                  </div>
                  <div className="font-semibold group-hover:text-gold ltr">{p.film}</div>
                  {p.when && <div className="text-sm text-gold">{p.when}</div>}
                  {p.venue && <div className="text-sm text-white/60">{p.venue}</div>}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Ticket holders */}
      {show("cta") && (
        <section className="px-5 py-20">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 rounded-3xl border border-gold/25 bg-gradient-to-br from-[#2a2110] via-[#15130d] to-[#0b0b0f] p-10 md:p-14">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-bold sm:text-3xl">{c.home.ctaTitle}</h2>
              <p className="text-white/70">{c.home.ctaSub}</p>
            </div>
            <Link href="/access#guest" className="btn btn-lg btn-primary">{c.home.findTicket}</Link>
          </div>
        </section>
      )}
    </main>
  );
}
