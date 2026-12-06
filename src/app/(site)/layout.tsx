import Link from "next/link";
import { getLang, hasStaffSession } from "@/lib/server";
import { content } from "@/lib/site-content";
import { Logo } from "@/components/brand";
import { LangToggle } from "@/components/server";
import { NavLinks } from "@/components/site-client";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const lang = await getLang();
  const c = content(lang);
  // signed-in staff get a straight link to their dashboard
  const account: [string, string] = (await hasStaffSession()) ? ["/admin", c.nav.dashboard] : ["/access", c.nav.signIn];
  const nav: [string, string][] = [
    ["/", c.nav.home],
    ["/premieres", c.nav.premieres],
    ["/info", c.nav.info],
    ["/about", c.nav.about],
  ];
  return (
    <div className="site flex-1 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0b0f]/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
          <Link href="/" aria-label="PassMaster">
            <Logo lang={lang} size={34} />
          </Link>
          <nav className="hidden md:flex items-center gap-6 ms-4">
            <NavLinks items={nav} />
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <LangToggle lang={lang} className="btn btn-sm btn-ghost" />
            <Link href={account[0]} className="btn btn-sm btn-primary hidden sm:inline-flex">
              {account[1]}
            </Link>
            <details className="relative md:hidden">
              <summary className="btn btn-sm btn-ghost list-none cursor-pointer" aria-label={c.nav.menu}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
                </svg>
              </summary>
              <div className="absolute end-0 mt-2 w-56 rounded-xl border border-white/10 bg-[#141419] p-2 shadow-2xl flex flex-col">
                <NavLinks items={[...nav, account]} className="rounded-lg px-3 py-2 hover:bg-white/5" />
              </div>
            </details>
          </div>
        </div>
      </header>

      <div className="flex-1">{children}</div>

      <footer className="border-t border-white/10 bg-[#08080b]">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:grid-cols-2 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <Link href="/" aria-label="PassMaster home" className="inline-block">
              <Logo lang={lang} size={30} />
            </Link>
            <p className="max-w-sm text-sm text-white/60">{c.footer.blurb}</p>
          </div>
          <div className="space-y-2 text-sm">
            <div className="site-eyebrow mb-3">{c.footer.explore}</div>
            {nav.map(([href, label]) => (
              <Link key={href} href={href} className="block text-white/70 hover:text-white">
                {label}
              </Link>
            ))}
          </div>
          <div className="space-y-2 text-sm">
            <div className="site-eyebrow mb-3">{c.footer.access}</div>
            <Link href="/access#guest" className="block text-white/70 hover:text-white">{c.footer.guests}</Link>
            <Link href="/access#sponsor" className="block text-white/70 hover:text-white">{c.footer.sponsors}</Link>
            <Link href="/login" className="block text-white/70 hover:text-white">{c.footer.staff}</Link>
            <Link href="/scan/join" className="block text-white/70 hover:text-white">{c.footer.door}</Link>
          </div>
        </div>
        <div className="border-t border-white/5 py-5 text-center text-xs text-white/40">
          © 2026 PassMaster · passmaster.me · {c.footer.rights}
        </div>
      </footer>
    </div>
  );
}
