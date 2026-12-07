import Link from "next/link";
import { assignableRoles, can, getLang, requireMember } from "@/lib/server";
import { t } from "@/lib/i18n";
import { LangToggle } from "@/components/server";
import { signOut } from "@/app/login/actions";
import { Logo } from "@/components/brand";
import { canManageVenues } from "@/lib/venues";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const m = await requireMember();
  const lang = await getLang();
  return (
    <div className="flex-1 flex flex-col">
      <header className="bg-[#16161a] text-white print:hidden">
        {/* phones: logo + buttons on the first row, the menu scrolls sideways on the second; wider screens: one row */}
        <div className="max-w-6xl mx-auto px-4 flex flex-wrap items-center gap-x-4 py-2 md:h-14 md:flex-nowrap md:py-0">
          <Link href="/" className="font-bold text-lg shrink-0" aria-label="PassMaster home">
            <Logo lang={lang} tone="light" size={30} />
          </Link>
          <nav className="order-last -mx-4 flex w-[calc(100%+2rem)] no-scrollbar gap-1 overflow-x-auto whitespace-nowrap px-3 pt-2 text-sm text-white/80 md:order-none md:mx-0 md:w-auto md:gap-3 md:overflow-visible md:p-0">
            {[
              ["/admin", t(lang, "events")],
              ...(canManageVenues(m) ? [["/admin/venues", t(lang, "venuesNav")]] : []),
              ["/admin/forms", t(lang, "regNav")],
              ...(can(m, "website") ? [["/admin/website", t(lang, "wsNav")]] : []),
              ...(assignableRoles(m).length ? [["/admin/team", t(lang, "team")]] : []),
            ].map(([href, label]) => (
              <Link key={href} href={href} className="rounded-md px-2 py-1.5 hover:bg-white/10 hover:text-white md:px-0 md:hover:bg-transparent">
                {label}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-1 text-sm sm:gap-2">
            <span className="text-white/60 hidden lg:inline ltr">{m.email}</span>
            <LangToggle lang={lang} className="btn btn-sm btn-ghost" />
            <form action={signOut}>
              <button className="btn btn-sm btn-ghost" type="submit">
                {t(lang, "signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="max-w-6xl w-full min-w-0 mx-auto px-3 py-4 sm:px-4 sm:py-6 flex-1">{children}</main>
    </div>
  );
}
