import Link from "next/link";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/supabase";
import { can, getLang, requireMember, siteUrl } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { all } from "@/lib/report";
import { emailEnabled } from "@/lib/email";
import { Flash } from "@/components/server";
import { ConfirmButton, CopyButton } from "@/components/client";
import { canManageForms, formIsOpen, maskCivilId, REG_FORM_COLS, regNumber, type RegForm, type Registration } from "@/lib/registration";
import { cancelRegistration, deleteForm, resendConfirmation, setFormStatus, updateForm } from "../../form-actions";
import { FormFields } from "../FormFields";

const REG_COLS = "id, number, name, phone, email, civil_id, language, status, email_status, created_at";

export default async function FormPage({ params, searchParams }: PageProps<"/admin/forms/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const m = await requireMember();
  const lang = await getLang();
  const f = must(await db().from("registration_forms").select(REG_FORM_COLS).eq("id", id).eq("org_id", m.orgId).maybeSingle()) as RegForm | null;
  if (!f) redirect("/admin/forms");
  const manage = canManageForms(m);
  const fullCivil = can(m, "privacy");

  const rows = await all<Registration>((a, b) => db().from("registrations").select(REG_COLS).eq("form_id", f.id).order("number", { ascending: false }).range(a, b));
  const live = rows.filter((r) => r.status === "registered");
  const showCancelled = sp.cancelled === "1";
  const q = String(sp.q ?? "").trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const shown = rows
    .filter((r) => showCancelled || r.status === "registered")
    .filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.email.includes(q) ||
        (qDigits && (r.phone.includes(qDigits) || String(r.number) === String(Number(qDigits)) || (fullCivil && r.civil_id?.includes(qDigits)))),
    );
  const link = `${siteUrl()}/r/${f.slug}`;
  const open = formIsOpen(f);
  const sent = live.filter((r) => r.email_status === "sent").length;
  const pill = (s: Registration["email_status"]) => (s === "sent" ? "pill-green" : s === "failed" ? "pill-red" : "");

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="flex flex-wrap items-baseline gap-3">
        <Link href="/admin/forms" className="text-sm text-muted hover:text-brand">
          {t(lang, "regNav")} /
        </Link>
        <h1 className="text-2xl font-bold">{f.title}</h1>
        <span className={`pill ${open ? "pill-green" : "pill-red"}`}>{t(lang, open ? "regOpenNow" : "regClosedNow")}</span>
        {f.event_date && <span className="text-sm text-muted">{fmt(f.event_date, f.time_zone, lang)}</span>}
      </div>

      <div className="card flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t(lang, "publicLink")}:</span>
        <a href={link} target="_blank" rel="noopener" className="font-medium text-brand underline ltr">
          {link.replace(/^https?:\/\//, "")}
        </a>
        <CopyButton text={link} label={t(lang, "copyLink")} done={t(lang, "copied")} />
        {manage && (
          <form action={setFormStatus} className="ms-auto">
            <input type="hidden" name="form_id" value={f.id} />
            <input type="hidden" name="status" value={f.status === "open" ? "closed" : "open"} />
            <button className={`btn btn-sm ${f.status === "open" ? "" : "btn-primary"}`}>{t(lang, f.status === "open" ? "closeRegistration" : "openRegistration")}</button>
          </form>
        )}
      </div>
      {!emailEnabled() && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{t(lang, "emailOff")}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t(lang, "registeredCount")} value={f.capacity ? `${live.length} / ${f.capacity}` : String(live.length)} />
        <Stat label={t(lang, "remaining")} value={f.capacity ? String(Math.max(0, f.capacity - live.length)) : "—"} />
        <Stat label={t(lang, "emailCol")} value={`${sent} / ${live.length}`} />
        <Stat label={t(lang, "cancelled")} value={String(rows.length - live.length)} />
      </div>

      <div className="card space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex flex-1 flex-wrap gap-2" method="get">
            <input className="input max-w-xs flex-1" name="q" defaultValue={q} placeholder={t(lang, "searchRegs")} />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="cancelled" value="1" defaultChecked={showCancelled} /> {t(lang, "showCancelled")}
            </label>
            <button className="btn btn-sm">{t(lang, "search")}</button>
          </form>
          <a className="btn btn-sm btn-primary" href={`/admin/forms/${f.id}/xlsx`}>
            {t(lang, "downloadExcel")}
          </a>
        </div>
        {shown.length ? (
          <table className="list">
            <thead>
              <tr>
                <th>{t(lang, "regNo")}</th>
                <th>{t(lang, "name")}</th>
                <th>{t(lang, "phone")}</th>
                <th>{t(lang, "email")}</th>
                {f.civil_id !== "off" && <th>{t(lang, "civilIdCol")}</th>}
                <th>{t(lang, "dateTime")}</th>
                <th>{t(lang, "emailCol")}</th>
                {manage && <th />}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.status === "cancelled" ? "opacity-50 line-through" : ""}>
                  <td className="font-mono tabular-nums">{regNumber(r.number)}</td>
                  <td className="font-medium">{r.name}</td>
                  <td className="ltr tabular-nums">{r.phone}</td>
                  <td className="ltr text-sm">{r.email}</td>
                  {f.civil_id !== "off" && <td className="ltr tabular-nums text-sm">{fullCivil ? (r.civil_id ?? "") : maskCivilId(r.civil_id)}</td>}
                  <td className="whitespace-nowrap text-xs text-muted">{fmt(r.created_at, f.time_zone, lang)}</td>
                  <td>
                    <span className={`pill ${pill(r.email_status)}`}>{r.email_status}</span>
                  </td>
                  {manage && (
                    <td className="whitespace-nowrap">
                      {r.status === "registered" && (
                        <div className="flex gap-1">
                          <form action={resendConfirmation}>
                            <input type="hidden" name="form_id" value={f.id} />
                            <input type="hidden" name="reg_id" value={r.id} />
                            <button className="btn btn-sm">{t(lang, "resendEmail")}</button>
                          </form>
                          <form action={cancelRegistration}>
                            <input type="hidden" name="form_id" value={f.id} />
                            <input type="hidden" name="reg_id" value={r.id} />
                            <ConfirmButton label={t(lang, "cancelReg")} question={t(lang, "cancelRegQ")} className="btn btn-sm btn-danger" />
                          </form>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted">{t(lang, "noRegs")}</p>
        )}
      </div>

      <details className="card" open={!rows.length && manage}>
        <summary className="cursor-pointer font-semibold">{t(lang, "formSettings")}</summary>
        <form action={updateForm} className="mt-3 space-y-3">
          <input type="hidden" name="form_id" value={f.id} />
          <FormFields lang={lang} f={f} disabled={!manage} />
          {manage && <button className="btn btn-primary">{t(lang, "save")}</button>}
        </form>
        {manage && rows.length === 0 && (
          <form action={deleteForm} className="mt-4 border-t border-line pt-4">
            <input type="hidden" name="form_id" value={f.id} />
            <ConfirmButton label={t(lang, "deleteForm")} question={t(lang, "deleteFormQ")} className="btn btn-sm btn-danger" />
          </form>
        )}
      </details>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card">
      <div className="text-sm text-muted">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}
