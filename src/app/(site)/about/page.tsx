import type { Metadata } from "next";
import Image from "next/image";
import { getLang } from "@/lib/server";
import { siteContent } from "@/lib/site-settings";
import { Logo } from "@/components/brand";
import { PageHero } from "@/components/site";
import original from "../../../../public/brand/passmaster-logo-original.webp";

export const metadata: Metadata = { title: "About · PassMaster" };

export default async function AboutPage() {
  const lang = await getLang();
  const { c } = await siteContent(lang);
  return (
    <main>
      <PageHero title={c.about.title} sub={c.about.lead} />

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="mb-8 text-2xl font-bold">{c.about.whatTitle}</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {c.about.what.map(([h, p]) => (
            <div key={h} className="site-card space-y-2">
              <h3 className="text-lg font-semibold text-gold">{h}</h3>
              <p className="text-sm text-white/70">{p}</p>
            </div>
          ))}
        </div>

        <h2 className="mb-8 mt-16 text-2xl font-bold">{c.about.orgTitle}</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {c.about.org.map(([h, p]) => (
            <div key={h} className="site-card space-y-2">
              <h3 className="text-lg font-semibold text-gold">{h}</h3>
              <p className="text-sm text-white/70">{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2">
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">{c.about.brandTitle}</h2>
            <p className="text-white/70">{c.about.brandText}</p>
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <Logo size={44} />
            </div>
          </div>
          <div className="rounded-3xl bg-gradient-to-br from-[#fff8e6] to-[#f1e2b8] p-8">
            <Image src={original} alt="PassMaster" className="mx-auto h-auto w-full max-w-sm" sizes="(min-width: 768px) 384px, 90vw" />
          </div>
        </div>
      </section>
    </main>
  );
}
