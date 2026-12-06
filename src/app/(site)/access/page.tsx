import type { Metadata } from "next";
import Link from "next/link";
import { getLang, hasStaffSession } from "@/lib/server";
import { content } from "@/lib/site-content";
import { PageHero } from "@/components/site";

export const metadata: Metadata = { title: "Sign in · PassMaster" };

export default async function AccessPage() {
  const lang = await getLang();
  const a = content(lang).access;
  const signedIn = await hasStaffSession();
  const cards = [
    { id: "guest", icon: "🎟️", title: a.guestTitle, text: a.guestText, hint: a.guestHint },
    { id: "sponsor", icon: "🤝", title: a.sponsorTitle, text: a.sponsorText, hint: a.sponsorHint },
    { id: "staff", icon: "🗂️", title: a.staffTitle, text: a.staffText, href: signedIn ? "/admin" : "/login", cta: signedIn ? content(lang).nav.dashboard : a.staffCta },
    { id: "door", icon: "📱", title: a.doorTitle, text: a.doorText, href: "/scan/join", cta: a.doorCta },
  ];
  return (
    <main>
      <PageHero title={a.title} sub={a.sub} />
      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-16 md:grid-cols-2">
        {cards.map((c) => (
          <div key={c.id} id={c.id} className="site-card scroll-mt-24 space-y-3 target:border-gold/60">
            <div className="text-3xl" aria-hidden>
              {c.icon}
            </div>
            <h2 className="text-xl font-semibold">{c.title}</h2>
            <p className="text-white/70">{c.text}</p>
            {c.hint && <p className="text-sm text-white/45">{c.hint}</p>}
            {c.href && (
              <Link href={c.href} className="btn btn-primary">
                {c.cta}
              </Link>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
