import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";
import { getLang } from "@/lib/server";
import { content } from "@/lib/site-content";
import { fmt } from "@/lib/time";
import { formIntro, formIsOpen, formTitle, REG_FORM_COLS, type RegForm } from "@/lib/registration";
import { RegisterForm } from "./RegisterForm";

async function loadForm(slug: string): Promise<RegForm | null> {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return null;
  const { data } = await db().from("registration_forms").select(REG_FORM_COLS).eq("slug", slug).maybeSingle();
  return data as RegForm | null;
}

export async function generateMetadata({ params }: PageProps<"/r/[slug]">): Promise<Metadata> {
  const f = await loadForm((await params).slug);
  if (!f) return { title: "PassMaster" };
  const lang = await getLang();
  const title = `${formTitle(f, lang)} · PassMaster`;
  const description = formIntro(f, lang)?.slice(0, 160) ?? "Register online";
  return { title, description, openGraph: { title, description, siteName: "PassMaster", type: "website" } };
}

export default async function RegisterPage({ params }: PageProps<"/r/[slug]">) {
  const f = await loadForm((await params).slug);
  if (!f) notFound();
  const lang = await getLang();
  const c = content(lang).register;
  const intro = formIntro(f, lang);

  let left: number | null = null;
  if (f.capacity) {
    const { count } = await db().from("registrations").select("id", { count: "exact", head: true }).eq("form_id", f.id).eq("status", "registered");
    left = Math.max(0, f.capacity - (count ?? 0));
  }
  const open = formIsOpen(f) && left !== 0;

  return (
    <main>
      <section className="spotlights border-b border-white/10">
        <div className="mx-auto max-w-2xl space-y-4 px-5 py-14 md:py-16">
          <div className="site-eyebrow">{c.eyebrow}</div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{formTitle(f, lang)}</h1>
          {intro && <p className="whitespace-pre-line text-lg text-white/70">{intro}</p>}
          <dl className="flex flex-wrap gap-x-8 gap-y-2 pt-1 text-sm">
            {f.event_date && (
              <div>
                <dt className="text-white/50">{c.when}</dt>
                <dd className="font-medium">{fmt(f.event_date, f.time_zone, lang)}</dd>
              </div>
            )}
            {f.location && (
              <div>
                <dt className="text-white/50">{c.where}</dt>
                <dd className="font-medium">{f.location}</dd>
              </div>
            )}
          </dl>
          {open && (left !== null || f.closes_at) && (
            <p className="text-sm text-gold">
              {[left !== null && left <= 50 ? c.placesLeft.replace("{n}", String(left)) : "", f.closes_at ? c.closesOn.replace("{date}", fmt(f.closes_at, f.time_zone, lang)) : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-2xl px-5 py-10">
        {open ? (
          <RegisterForm formId={f.id} civilId={f.civil_id} text={c} />
        ) : (
          <div className="site-card text-center text-lg text-white/80">{left === 0 ? c.full : c.closed}</div>
        )}
      </section>
    </main>
  );
}
