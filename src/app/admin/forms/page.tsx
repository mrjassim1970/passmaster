import Link from "next/link";
import { db, must } from "@/lib/supabase";
import { getLang, requireMember, siteUrl } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { Flash } from "@/components/server";
import { canManageForms, formIsOpen, REG_FORM_COLS, type RegForm } from "@/lib/registration";
import { emailEnabled } from "@/lib/email";
import { createForm } from "../form-actions";
import { FormFields } from "./FormFields";

export default async function FormsPage({ searchParams }: PageProps<"/admin/forms">) {
  const m = await requireMember();
  const lang = await getLang();
  const sp = await searchParams;
  const forms = must(await db().from("registration_forms").select(REG_FORM_COLS).eq("org_id", m.orgId).order("created_at", { ascending: false })) as RegForm[];
  const counts = new Map<string, number>();
  await Promise.all(
    forms.map(async (f) => {
      const { count } = await db().from("registrations").select("id", { count: "exact", head: true }).eq("form_id", f.id).eq("status", "registered");
      counts.set(f.id, count ?? 0);
    }),
  );
  const manage = canManageForms(m);

  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t(lang, "regNav")}</h1>
        <p className="text-sm text-muted">{t(lang, "regIntro")}</p>
      </div>
      {!emailEnabled() && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{t(lang, "emailOff")}</p>}

      <div className="grid gap-3">
        {forms.length === 0 && <p className="text-muted">{t(lang, "emptyList")}</p>}
        {forms.map((f) => (
          <Link key={f.id} href={`/admin/forms/${f.id}`} className="card flex flex-wrap items-center gap-x-4 gap-y-1 hover:border-brand">
            <span className="font-semibold">{f.title}</span>
            <span className="text-sm text-muted ltr">{siteUrl().replace(/^https?:\/\//, "")}/r/{f.slug}</span>
            {f.event_date && <span className="text-sm text-muted">{fmt(f.event_date, f.time_zone, lang)}</span>}
            <span className="ms-auto text-sm tabular-nums">
              {t(lang, "registeredCount")}: <b>{counts.get(f.id)}</b>
              {f.capacity ? ` / ${f.capacity}` : ""}
            </span>
            <span className={`pill ${formIsOpen(f) ? "pill-green" : ""}`}>{t(lang, formIsOpen(f) ? "regOpenNow" : "regClosedNow")}</span>
          </Link>
        ))}
      </div>

      {manage && (
        <form action={createForm} className="card space-y-3">
          <h2 className="font-semibold">{t(lang, "newForm")}</h2>
          <FormFields lang={lang} />
          <button className="btn btn-primary" type="submit">
            {t(lang, "create")}
          </button>
        </form>
      )}
    </div>
  );
}
