import Link from "next/link";
import { getLang, requireEvent } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { fmt } from "@/lib/time";

const tabs: [string, Key][] = [
  ["", "overview"],
  ["/guests", "guests"],
  ["/media", "media"],
  ["/batches", "batchesTab"],
  ["/hosts", "sponsors"],
  ["/seats", "seats"],
  ["/gates", "gates"],
  ["/activity", "activity"],
  ["/reports", "reports"],
];

export default async function EventLayout({ children, params }: LayoutProps<"/admin/events/[id]">) {
  const { id } = await params;
  const { ev } = await requireEvent(id);
  const lang = await getLang();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="w-full text-xl font-bold sm:w-auto sm:text-2xl">{ev.name}</h1>
        <span className="pill ltr">{ev.code}</span>
        <span className={`pill ${ev.status === "active" ? "pill-green" : "pill-red"}`}>{t(lang, ev.status)}</span>
        <span className="text-sm text-muted">
          {ev.venue} · {fmt(ev.starts_at, ev.time_zone, lang)}
        </span>
      </div>
      {/* one row of tabs that scrolls sideways on phones instead of wrapping into a block */}
      <nav className="-mx-3 no-scrollbar flex gap-1 overflow-x-auto whitespace-nowrap border-b border-line px-1 sm:mx-0 sm:flex-wrap sm:px-0 print:hidden">
        {tabs.map(([p, k]) => (
          <Link key={k} href={`/admin/events/${ev.id}${p}`} className="shrink-0 px-3 py-2 text-sm hover:text-brand">
            {t(lang, k)}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
