import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent, siteUrl } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { decrypt } from "@/lib/crypto";
import { qrSvg } from "@/lib/tickets";
import { CopyButton } from "@/components/client";
import { Field, Flash } from "@/components/server";
import { addGate, newPin, openScannerHere, revokeDevice } from "../../../actions";
import { listHalls } from "@/lib/venues";

const isFuture = (iso: string) => Date.parse(iso) > Date.now();

type Gate = { id: string; name: string; join_code_enc: string | null; join_code_expires_at: string | null };
type Device = { id: string; gate_id: string; staff_name: string; created_at: string; last_seen_at: string | null; revoked_at: string | null };

export default async function GatesPage({ params, searchParams }: PageProps<"/admin/events/[id]/gates">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const gates = must(await db().from("gates").select("id,name,join_code_enc,join_code_expires_at").eq("event_id", ev.id).order("created_at")) as Gate[];
  const halls = await listHalls(m.orgId, ev.venue_id);
  const devices = must(await db().from("devices").select("*").eq("event_id", ev.id).order("created_at", { ascending: false })) as Device[];

  const gateCards = await Promise.all(
    gates.map(async (g) => {
      const live = g.join_code_enc && g.join_code_expires_at && isFuture(g.join_code_expires_at);
      const pin = live && edit ? decrypt(g.join_code_enc!) : null;
      const joinUrl = pin ? `${siteUrl()}/scan/join?code=${pin}` : null;
      const svg = joinUrl ? await qrSvg(joinUrl) : null;
      return { g, pin, joinUrl, svg };
    }),
  );

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      {gateCards.map(({ g, pin, joinUrl, svg }) => (
        <div key={g.id} className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold me-auto">{g.name}</h3>
            {edit && (
              <form action={newPin} className="flex gap-1 items-center">
                <input type="hidden" name="event_id" value={ev.id} />
                <input type="hidden" name="gate_id" value={g.id} />
                <label className="flex items-center gap-1 text-sm text-muted">
                  {t(lang, "pinHours")}
                  <input name="hours" type="number" min={1} max={72} required className="input ltr py-1 w-20 text-sm" placeholder="1–72" />
                </label>
                <button className="btn btn-sm">{t(lang, "newPin")}</button>
              </form>
            )}
            {edit && (
              <form action={openScannerHere}>
                <input type="hidden" name="event_id" value={ev.id} />
                <input type="hidden" name="gate_id" value={g.id} />
                <button className="btn btn-sm btn-primary">{t(lang, "openScannerHere")}</button>
              </form>
            )}
          </div>
          {pin && (
            <div className="flex flex-wrap gap-4 items-center">
              <div className="w-36 [&>svg]:w-full [&>svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg! }} />
              <div className="space-y-1">
                <div className="text-sm text-muted">{t(lang, "pin")}</div>
                <div className="text-4xl font-mono tracking-widest ltr">{pin}</div>
                <div className="text-xs text-muted">
                  {t(lang, "validUntil")} {fmt(g.join_code_expires_at, ev.time_zone, lang)}
                </div>
                <CopyButton text={joinUrl!} label={t(lang, "joinUrl")} done={t(lang, "copied")} />
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
          <table className="list">
            <thead>
              <tr>
                <th>{t(lang, "name")}</th>
                <th>{t(lang, "lastSeen")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {devices
                .filter((d) => d.gate_id === g.id)
                .map((d) => (
                  <tr key={d.id}>
                    <td>{d.staff_name}</td>
                    <td className="text-sm">{fmt(d.last_seen_at ?? d.created_at, ev.time_zone, lang, false)}</td>
                    <td>
                      {d.revoked_at ? (
                        <span className="pill">{t(lang, "revoked")}</span>
                      ) : (
                        edit && (
                          <form action={revokeDevice}>
                            <input type="hidden" name="event_id" value={ev.id} />
                            <input type="hidden" name="device_id" value={d.id} />
                            <button className="btn btn-sm btn-danger">{t(lang, "revoke")}</button>
                          </form>
                        )
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          </div>
        </div>
      ))}
      {edit && (
        <form action={addGate} className="card flex flex-wrap gap-2 items-end">
          <input type="hidden" name="event_id" value={ev.id} />
          <Field label={t(lang, "gateFor")}>
            <select className="input" name="hall_id" defaultValue={halls.find((h) => !gates.some((g) => g.name === h.name))?.id ?? ""}>
              {halls.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
              <option value="">{t(lang, "mainEntrance")}</option>
            </select>
            <input type="hidden" name="preset" value={t(lang, "mainEntrance")} />
          </Field>
          <Field label={t(lang, "otherName")}>
            <input className="input" name="name" placeholder="VIP door" maxLength={60} />
          </Field>
          <button className="btn btn-primary" type="submit">
            {t(lang, "addGate")}
          </button>
        </form>
      )}
    </div>
  );
}
