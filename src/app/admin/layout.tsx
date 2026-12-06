import Link from "next/link";
import { getLang, requireMember } from "@/lib/server";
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
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-4">
          <Link href="/" className="font-bold text-lg" aria-label="PassMaster home">
            <Logo lang={lang} tone="light" size={30} />
          </Link>
          <nav className="flex gap-3 text-sm text-white/80">
            <Link href="/admin">{t(lang, "events")}</Link>
            {canManageVenues(m) && <Link href="/admin/venues">{t(lang, "venuesNav")}</Link>}
            <Link href="/admin/forms">{t(lang, "regNav")}</Link>
            {m.role === "org_admin" && <Link href="/admin/website">{t(lang, "wsNav")}</Link>}
            {m.role === "org_admin" && <Link href="/admin/team">{t(lang, "team")}</Link>}
          </nav>
          <div className="ms-auto flex items-center gap-2 text-sm">
            <span className="text-white/60 hidden sm:inline ltr">{m.email}</span>
            <LangToggle lang={lang} className="btn btn-sm btn-ghost" />
            <form action={signOut}>
              <button className="btn btn-sm btn-ghost" type="submit">
                {t(lang, "signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="max-w-6xl w-full mx-auto px-4 py-6 flex-1">{children}</main>
    </div>
  );
}
