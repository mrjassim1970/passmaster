"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, can, requireMember } from "@/lib/server";
import { ABOUT_POINTS, SECTIONS, TEXT_KEYS, type AboutText, type Film, type SiteSettings } from "@/lib/site-settings";

const s = (fd: FormData, k: string, max = 600) => String(fd.get(k) ?? "").trim().slice(0, max);

async function requireAdmin() {
  const m = await requireMember();
  if (!can(m, "website")) redirect("/admin");
  return m;
}

function refresh() {
  revalidatePath("/", "layout");
}

export async function saveWebsite(fd: FormData) {
  const m = await requireAdmin();
  const data: SiteSettings = { hide: {} };
  for (const k of SECTIONS) if (fd.get(`show_${k}`) !== "on") data.hide![k] = true;
  for (const lang of ["en", "ar"] as const) {
    const text = Object.fromEntries(TEXT_KEYS.map((k) => [k, s(fd, `${lang}_${k}`)]).filter(([, v]) => v));
    const steps: [string, string][] = [0, 1, 2].map((i) => [s(fd, `${lang}_step${i}_h`), s(fd, `${lang}_step${i}_p`)]);
    const films: Film[] = [];
    for (let i = 0; i < 8; i++) {
      const f: Film = [s(fd, `${lang}_film${i}_y`), s(fd, `${lang}_film${i}_n`), s(fd, `${lang}_film${i}_t`)];
      if (f[0] || f[1]) films.push(f);
    }
    const points = (key: "what" | "org") =>
      Array.from({ length: ABOUT_POINTS }, (_, i): [string, string] => [s(fd, `${lang}_${key}${i}_h`, 80), s(fd, `${lang}_${key}${i}_p`, 300)]).filter(([h]) => h);
    const about: AboutText = Object.fromEntries(
      Object.entries({
        lead: s(fd, `${lang}_about_lead`, 800),
        whatTitle: s(fd, `${lang}_about_whatTitle`, 80),
        orgTitle: s(fd, `${lang}_about_orgTitle`, 80),
        what: points("what"),
        org: points("org"),
      }).filter(([, v]) => v.length),
    );
    data[lang] = {
      text,
      ...(Object.keys(about).length && { about }),
      // steps are only used when all three have a title, so the layout never shows a half-empty step
      ...(steps.every(([h]) => h) && { steps }),
      ...(films.length && { films }),
    };
  }
  must(await db().from("site_settings").upsert({ org_id: m.orgId, data, updated_by: m.email, updated_at: new Date().toISOString() }));
  await audit(m.orgId, m.email, "website.update", { entity: "site_settings", entityId: m.orgId, details: { hidden: Object.keys(data.hide ?? {}) } });
  refresh();
  redirect("/admin/website?msg=k:saved");
}

export async function resetWebsite() {
  const m = await requireAdmin();
  must(await db().from("site_settings").delete().eq("org_id", m.orgId));
  await audit(m.orgId, m.email, "website.reset", { entity: "site_settings", entityId: m.orgId });
  refresh();
  redirect("/admin/website?msg=k:wsResetDone");
}
