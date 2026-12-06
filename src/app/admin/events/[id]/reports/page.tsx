import { getLang, requireEvent } from "@/lib/server";
import { t, type Key, type Lang } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { loadReport, type Line } from "@/lib/report";
import { PrintButton, Refresher } from "@/components/client";

/** scan result (snake_case in the database) → its label key */
const resultKey = (r: string) => r.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) as Key;

export default async function ReportsPage({ params }: PageProps<"/admin/events/[id]/reports">) {
  const { id } = await params;
  const { ev } = await requireEvent(id);
  const lang = await getLang();
  const r = await loadReport(ev);
  const tf = (iso: string | null) => fmt(iso, ev.time_zone, lang, false);
  const max = Math.max(1, ...r.arrivals.map((a) => a.n));
  const label = (k: string) => {
    const key = resultKey(k);
    const s = t(lang, key);
    return s || k;
  };

  return (
    <div className="space-y-4">
      <Refresher seconds={15} />

      <div className="flex flex-wrap items-center gap-2">
        <p className="me-auto text-sm text-muted">{t(lang, "updatedAt", { time: fmt(r.generatedAt, ev.time_zone, lang) })}</p>
        <a className="btn btn-sm btn-primary print:hidden" href={`/admin/events/${ev.id}/reports/xlsx`}>
          {t(lang, "downloadExcel")}
        </a>
        <PrintButton label={t(lang, "printReport")} className="btn btn-sm print:hidden" />
      </div>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={t(lang, "invitedParties")} value={r.parties} />
        <Stat label={t(lang, "ticketsIssued")} value={r.issued} />
        <Stat label={t(lang, "checkedIn")} value={r.checkedIn} accent />
        <Stat label={t(lang, "toArrive")} value={r.toArrive} />
        <Stat label={t(lang, "cancelled")} value={r.cancelled} muted />
      </div>

      <div className="card space-y-2">
        <div className="flex items-baseline justify-between">
          <h3 className="font-semibold">{t(lang, "attendance")}</h3>
          <span className="text-2xl font-bold tabular-nums">{r.pct}%</span>
        </div>
        <Bar value={r.checkedIn} of={r.issued} />
        <p className="text-sm text-muted tabular-nums">
          {r.checkedIn} / {r.issued}
        </p>
      </div>

      {/* Arrivals over time */}
      <div className="card space-y-3 break-inside-avoid">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h3 className="me-auto font-semibold">{t(lang, "arrivalsChart")}</h3>
          {r.peak && <span className="text-sm">{t(lang, "peakTime", { time: r.peak.label, n: r.peak.n })}</span>}
          {r.firstIn && <span className="text-sm text-muted">{t(lang, "firstLastIn", { first: tf(r.firstIn), last: tf(r.lastIn) })}</span>}
        </div>
        {r.arrivals.length ? (
          <div className="overflow-x-auto">
            <div className="flex h-44 min-w-full items-end gap-1 ltr" style={{ width: Math.max(r.arrivals.length * 28, 300) }}>
              {r.arrivals.map((a) => (
                <div key={a.at} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${a.label}: ${a.n}`}>
                  <span className="text-[10px] tabular-nums text-muted">{a.n || ""}</span>
                  <div className="w-full rounded-t bg-brand" style={{ height: `${(a.n / max) * 100}%`, minHeight: a.n ? 2 : 0 }} />
                  <span className="text-[10px] tabular-nums text-muted">{a.label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">{t(lang, "noArrivals")}</p>
        )}
      </div>

      {/* Sponsors */}
      <div className="card overflow-x-auto break-inside-avoid">
        <h3 className="mb-2 font-semibold">{t(lang, "byHost")}</h3>
        <table className="list">
          <thead>
            <tr>
              <th>{t(lang, "sponsors")}</th>
              <th className="text-end">{t(lang, "allowance")}</th>
              <th className="text-end">{t(lang, "given")}</th>
              <th className="text-end">{t(lang, "checkedIn")}</th>
              <th className="text-end">{t(lang, "notArrived")}</th>
              <th className="w-40">{t(lang, "usedPct")}</th>
            </tr>
          </thead>
          <tbody>
            {r.sponsors.map((s) => (
              <tr key={s.key || "direct"}>
                <td className={s.key ? "font-medium" : "text-muted"}>{s.key ? s.name : t(lang, "direct")}</td>
                <td className="text-end tabular-nums">{s.quota ?? "—"}</td>
                <td className="text-end tabular-nums">{s.given}</td>
                <td className="text-end tabular-nums">{s.in}</td>
                <td className="text-end tabular-nums">{s.given - s.in}</td>
                <td>
                  <Pct line={s} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Group title={t(lang, "hallFill")} lines={r.halls} lang={lang} capacity />
        <Group title={t(lang, "byCategory")} lines={r.categories} lang={lang} />
        <div className="card space-y-2 break-inside-avoid">
          <h3 className="font-semibold">{t(lang, "byGate")}</h3>
          {r.gates.length ? (
            r.gates.map((g) => (
              <div key={g.key || "none"} className="flex justify-between text-sm">
                <span className={g.key ? "" : "text-muted"}>{g.key ? g.name : t(lang, "noGate")}</span>
                <span className="tabular-nums font-medium">{g.in}</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted">—</p>
          )}
        </div>
      </div>

      <div className="card space-y-2 break-inside-avoid">
        <h3 className="font-semibold">{t(lang, "doorIssues")}</h3>
        {r.doorIssues.length ? (
          <div className="flex flex-wrap gap-2">
            {r.doorIssues.map((d) => (
              <span key={d.result} className="pill pill-red">
                {label(d.result)} · {d.n}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t(lang, "noDoorIssues")}</p>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, accent, muted }: { label: string; value: number; accent?: boolean; muted?: boolean }) {
  return (
    <div className={`card ${accent ? "border-brand" : ""}`}>
      <div className="text-sm text-muted">{label}</div>
      <div className={`text-3xl font-bold tabular-nums ${accent ? "text-brand" : muted ? "text-muted" : ""}`}>{value}</div>
    </div>
  );
}

function Bar({ value, of }: { value: number; of: number }) {
  const pct = of ? Math.min(100, (value / of) * 100) : 0;
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-line print:border print:border-line">
      <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Pct({ line }: { line: Line }) {
  const pct = line.given ? Math.round((line.in / line.given) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <Bar value={line.in} of={line.given} />
      </div>
      <span className="w-10 text-end text-xs tabular-nums">{line.given ? `${pct}%` : "—"}</span>
    </div>
  );
}

function Group({ title, lines, lang, capacity }: { title: string; lines: Line[]; lang: Lang; capacity?: boolean }) {
  return (
    <div className="card space-y-3 break-inside-avoid">
      <h3 className="font-semibold">{title}</h3>
      {lines.length ? (
        lines.map((l) => (
          <div key={l.key} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span>{l.name}</span>
              <span className="tabular-nums">
                {capacity && l.capacity ? `${l.given} / ${l.capacity}` : `${l.in} / ${l.given}`}
              </span>
            </div>
            {capacity && l.capacity ? <Bar value={l.given} of={l.capacity} /> : <Bar value={l.in} of={l.given} />}
            {capacity && <div className="text-xs text-muted tabular-nums">{t(lang, "checkedIn")}: {l.in}</div>}
          </div>
        ))
      ) : (
        <p className="text-sm text-muted">—</p>
      )}
    </div>
  );
}
