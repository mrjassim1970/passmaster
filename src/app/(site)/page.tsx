import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { EMPTY_MEDIA, mediaUrl } from "@/lib/media";
import { getLang } from "@/lib/server";
import { siteContent } from "@/lib/site-settings";
import { nextEvent } from "@/lib/site";
import { fmt } from "@/lib/time";
import { Mark } from "@/components/brand";
import { AuthLinkForwarder } from "@/components/client";
import { Countdown } from "@/components/site-client";
import { VenueBadge } from "@/components/site";

/** Link previews (WhatsApp etc.) show the next premiere's banner, or its poster. */
export async function generateMetadata(): Promise<Metadata> {
  const ev = await nextEvent();
  const img = ev?.media.banner ?? ev?.media.poster;
  const title = ev ? `${ev.movie_title || ev.name} · PassMaster` : "PassMaster";
  const description = "Guest tickets for film premieres";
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
  const ev = await nextEvent();
  const title = ev?.movie_title || ev?.name;
  const media = ev?.media ?? EMPTY_MEDIA;

  return (
    <main>
      <AuthLinkForwarder />

      {/* Hero: the next premiere */}
      <section className="spotlights relative overflow-hidden">
        {media.banner && (
          <>
            <Image src={mediaUrl(media.banner.path)} alt="" fill preload sizes="100vw" className="object-cover opacity-40" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0f] via-[#0b0b0f]/70 to-[#0b0b0f]/30" aria-hidden />
          </>
        )}
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:grid-cols-[1.15fr_1fr] md:py-24">
          <div className="space-y-6">
            <div className="site-eyebrow">{ev ? c.home.nextPremiere : c.home.invitationOnly}</div>
            <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
              {ev && media.logo ? (
                <>
                  <span className="sr-only">{title}</span>
                  <Image
                    src={mediaUrl(media.logo.path)}
                    alt=""
                    width={media.logo.width ?? 600}
                    height={media.logo.height ?? 300}
                    sizes="(min-width: 768px) 520px, 90vw"
                    className="h-auto max-h-48 w-auto max-w-full"
                  />
                </>
              ) : ev ? (
                <span className="ltr">{title}</span>
              ) : (
                c.home.noEvent
              )}
            </h1>
            {ev ? (
              <div className="space-y-1 text-lg text-white/75">
                {ev.movie_title && ev.name !== ev.movie_title && <div>{ev.name}</div>}
                <div>{fmt(ev.starts_at, ev.time_zone, lang)}</div>
                {ev.venue && <div>{ev.venue}</div>}
              </div>
            ) : (
              <p className="max-w-md text-lg text-white/70">{c.home.noEventSub}</p>
            )}
            {media.venue && <VenueBadge item={media.venue} label={c.home.hostedAt} name={ev?.venue} size="lg" />}
            {show("countdown") && ev?.starts_at && <Countdown iso={ev.starts_at} labels={c.home.countdown} />}
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/access#guest" className="btn btn-lg btn-primary">
                {c.home.findTicket}
              </Link>
              <Link href="/info" className="btn btn-lg btn-ghost">
                {c.home.eventInfo}
              </Link>
            </div>
          </div>

          {media.poster ? (
            /* Film poster in a gold frame */
            <div className="relative mx-auto w-full max-w-xs">
              <div className="absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgb(233_180_64/0.35),transparent)] blur-2xl" aria-hidden />
              <div className="relative rotate-[2deg] rounded-2xl bg-gradient-to-br from-[#fbe08a] via-[#e9b440] to-[#b47b14] p-[3px] shadow-[0_30px_80px_-20px_rgb(233_180_64/0.45)]">
                <div className="relative aspect-[2/3] overflow-hidden rounded-[13px] bg-[#111116]">
                  <Image src={mediaUrl(media.poster.path)} alt={title ?? ""} fill preload sizes="(min-width: 768px) 320px, 80vw" className="object-cover" />
                </div>
              </div>
            </div>
          ) : (
          /* Gold admit-one ticket */
          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgb(233_180_64/0.35),transparent)] blur-2xl" aria-hidden />
            <div className="relative rotate-[-4deg] rounded-2xl bg-gradient-to-br from-[#fbe08a] via-[#e9b440] to-[#b47b14] p-[2px] shadow-[0_30px_80px_-20px_rgb(233_180_64/0.45)]">
              <div className="relative grid grid-cols-[1fr_auto] overflow-hidden rounded-[14px] bg-[#111116]">
                <div className="space-y-5 p-6">
                  <div className="flex items-center justify-between">
                    <span className="site-eyebrow">{c.home.admit}</span>
                    <Mark size={30} />
                  </div>
                  <div className="text-2xl font-bold leading-tight ltr">{title ?? "PassMaster"}</div>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-white/50 text-xs">{c.info.when}</div>
                      <div className="font-medium">{ev?.starts_at ? fmt(ev.starts_at, ev.time_zone, lang) : c.info.tbc}</div>
                    </div>
                    <div>
                      <div className="text-white/50 text-xs">{c.info.venue}</div>
                      <div className="font-medium">{ev?.venue ?? c.info.tbc}</div>
                    </div>
                  </div>
                  <div className="text-xs text-gold font-semibold">{c.home.invitationOnly}</div>
                </div>
                <div className="relative flex w-24 flex-col items-center justify-center border-s-2 border-dashed border-white/15 bg-[#0d0d11] p-3">
                  <div className="grid grid-cols-5 gap-[3px]" aria-hidden>
                    {QR_DOTS.map((on, i) => (
                      <span key={i} className={`h-2.5 w-2.5 rounded-[2px] ${on ? "bg-gold" : "bg-white/10"}`} />
                    ))}
                  </div>
                  <div className="mt-3 text-[10px] text-white/40 ltr">PM1</div>
                </div>
                <span className="absolute -start-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#0b0b0f]" aria-hidden />
                <span className="absolute -end-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#0b0b0f]" aria-hidden />
              </div>
            </div>
          </div>
          )}
        </div>
      </section>

      {/* Sponsors */}
      {show("sponsors") && media.sponsors.length > 0 && (
        <section className="border-y border-white/10 bg-white/[0.02]">
          <div className="mx-auto max-w-6xl px-5 py-10">
            <div className="site-eyebrow mb-6 text-center">{c.home.sponsorsTitle}</div>
            <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
              {media.sponsors.map((s) => (
                <li key={s.id} className="relative h-14 w-36" title={s.caption ?? undefined}>
                  <Image src={mediaUrl(s.path)} alt={s.caption ?? ""} fill sizes="144px" className="object-contain" />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Gallery */}
      {show("gallery") && media.gallery.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 pt-20">
          <h2 className="mb-8 text-3xl font-bold">{c.home.galleryTitle}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {media.gallery.map((g) => (
              <figure key={g.id} className="space-y-2">
                <div className="relative aspect-video overflow-hidden rounded-xl border border-white/10">
                  <Image src={mediaUrl(g.path)} alt={g.caption ?? ""} fill sizes="(min-width: 768px) 380px, 50vw" className="object-cover" />
                </div>
                {g.caption && <figcaption className="text-sm text-white/60">{g.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* How it works */}
      {show("how") && (
      <section className="mx-auto max-w-6xl px-5 py-20">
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
      </section>
      )}

      {/* Who it is for */}
      {show("who") && (
      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="mb-10 text-3xl font-bold">{c.home.whoTitle}</h2>
          <div className="grid gap-5 md:grid-cols-3">
            {c.home.who.map(([h, p], i) => (
              <Link key={h} href={["/access#guest", "/access#sponsor", "/access#staff"][i]} className="site-card group space-y-2 transition hover:border-gold/50">
                <h3 className="text-lg font-semibold group-hover:text-gold">{h} →</h3>
                <p className="text-sm text-white/65">{p}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Series teaser */}
      {show("history") && (
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div className="space-y-2">
            <h2 className="text-3xl font-bold">{c.home.historyTitle}</h2>
            <p className="text-white/60">{c.home.historySub}</p>
          </div>
          <Link href="/premieres" className="btn btn-ghost">{c.home.historyCta} →</Link>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {c.premieres.films.map(([year, name]) => (
            <div key={year} className="site-card flex items-center gap-4">
              <div className="text-3xl font-extrabold text-gold tabular-nums">{year}</div>
              <div className="font-medium ltr">{name}</div>
            </div>
          ))}
        </div>
      </section>
      )}

      {/* Call to action */}
      {show("cta") && (
      <section className="px-5 pb-20">
        <div className="mx-auto max-w-6xl rounded-3xl bg-gradient-to-br from-[#2a2110] via-[#15130d] to-[#0b0b0f] border border-gold/25 p-10 md:p-14 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <h2 className="text-2xl font-bold sm:text-3xl">{c.home.ctaTitle}</h2>
            <p className="text-white/70">{c.home.ctaSub}</p>
          </div>
          <Link href="/access" className="btn btn-lg btn-primary">{c.nav.signIn}</Link>
        </div>
      </section>
      )}
    </main>
  );
}

// decorative pattern only; not a real code
const QR_DOTS = [1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1].map(Boolean);
