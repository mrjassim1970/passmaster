import { db, must } from "@/lib/supabase";
import { getLang, requireEvent } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { Refresher } from "@/components/client";
import type { Screening } from "@/lib/tickets";

type Row = { status: string; screening_id: string; guests: { category: string; host_id: string | null } | null };

export default async function ActivityPage({ params }: PageProps<"/admin/events/[id]/activity">) {
  const { id } = await params;
  const { ev } = await requireEvent(id);
  const lang = await getLang();
  const [tk, sc, hosts, scans, auditRes] = await Promise.all([
    db().from("tickets").select("status, screening_id, guests(category, host_id)").eq("event_id", ev.id).neq("status", "cancelled").limit(10000),
    db().from("screenings").select("*").eq("event_id", ev.id).order("sort"),
    db().from("hosts").select("id,name,quota").eq("event_id", ev.id),
    db().from("scans").select("id,result,source,reason,server_time, tickets(reference, guests(name)), gates(name)").eq("event_id", ev.id).order("server_time", { ascending: false }).limit(50),
    db().from("audit_log").select("*").eq("org_id", ev.org_id).eq("event_id", ev.id).order("at", { ascending: false }).limit(100),
  ]);
  const T = must(tk) as unknown as Row[];
  const S = must(sc) as Screening[];
  const H = must(hosts) as { id: string; name: string; quota: number }[];
  const admitted = T.filter((x) => x.status === "checked_in").length;

  const group = (key: (r: Row) => string) => {
    const m = new Map<string, { issued: number; in: number }>();
    for (const r of T) {
      const k = key(r);
      const v = m.get(k) ?? { issued: 0, in: 0 };
      v.issued++;
      if (r.status === "checked_in") v.in++;
      m.set(k, v);
    }
    return [...m.entries()].sort();
  };
  const resultCls = (r: string) => (r === "admitted" ? "pill-green" : ["wrong_event", "doors_closed"].includes(r) ? "pill-amber" : "pill-red");

  return (
    <div className="space-y-4">
      <Refresher seconds={5} />
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="card">
          <div className="text-sm text-muted">{t(lang, "admitted")}</div>
          <div className="text-4xl font-bold">{admitted}</div>
        </div>
        <div className="card">
          <div className="text-sm text-muted">{t(lang, "issued")}</div>
          <div className="text-4xl font-bold">{T.length}</div>
        </div>
        <div className="card">
          <div className="text-sm text-muted">{t(lang, "remaining")}</div>
          <div className="text-4xl font-bold">{T.length - admitted}</div>
        </div>
      </div>
      <div className="grid md:grid-cols-3 gap-3">
        <div className="card">
          <h3 className="font-semibold mb-2">{t(lang, "screenings")}</h3>
          {group((r) => S.find((s) => s.id === r.screening_id)?.name ?? "?").map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm">
              <span>{k}</span>
              <span>
                {v.in} / {v.issued}
              </span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3 className="font-semibold mb-2">{t(lang, "byCategory")}</h3>
          {group((r) => r.guests?.category ?? "?").map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm">
              <span>{k}</span>
              <span>
                {v.in} / {v.issued}
              </span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3 className="font-semibold mb-2">{t(lang, "byHost")}</h3>
          {group((r) => r.guests?.host_id ?? "")
            .filter(([k]) => k)
            .map(([k, v]) => {
              const h = H.find((x) => x.id === k);
              return (
                <div key={k} className="flex justify-between text-sm">
                  <span>{h?.name}</span>
                  <span>
                    {v.in} / {v.issued} ({t(lang, "quota")} {h?.quota})
                  </span>
                </div>
              );
            })}
        </div>
      </div>
      <div className="card overflow-x-auto">
        <div className="flex items-center mb-2">
          <h3 className="font-semibold me-auto">{t(lang, "recentScans")}</h3>
          <a className="btn btn-sm" href={`/admin/events/${ev.id}/export`}>
            {t(lang, "exportCsv")}
          </a>
        </div>
        <table className="list">
          <tbody>
            {(
              must(scans) as unknown as {
                id: string; result: string; source: string; reason: string | null; server_time: string;
                tickets: { reference: string; guests: { name: string } | null } | null; gates: { name: string } | null;
              }[]
            ).map((s) => (
              <tr key={s.id}>
                <td className="text-xs whitespace-nowrap">{fmt(s.server_time, ev.time_zone, lang, false)}</td>
                <td>
                  <span className={`pill ${resultCls(s.result)}`}>{s.result}</span>
                </td>
                <td>{s.tickets?.guests?.name}</td>
                <td className="font-mono text-xs ltr">{s.tickets?.reference}</td>
                <td className="text-xs">{s.gates?.name}</td>
                <td className="text-xs text-muted">
                  {s.source !== "online" ? s.source : ""} {s.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="card overflow-x-auto">
        <summary className="font-semibold cursor-pointer">{t(lang, "auditLog")}</summary>
        <table className="list mt-2">
          <tbody>
            {(must(auditRes) as { id: number; at: string; actor: string; action: string; reason: string | null; details: unknown }[]).map((a) => (
              <tr key={a.id}>
                <td className="text-xs whitespace-nowrap">{fmt(a.at, ev.time_zone, lang)}</td>
                <td className="text-xs ltr">{a.actor}</td>
                <td className="text-xs font-mono">{a.action}</td>
                <td className="text-xs text-muted ltr">
                  {a.reason} {a.details ? JSON.stringify(a.details).slice(0, 120) : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
