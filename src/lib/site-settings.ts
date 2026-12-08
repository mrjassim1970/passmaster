import "server-only";
import { cache } from "react";
import { db } from "./supabase";
import { content } from "./site-content";
import type { Lang } from "./i18n";

// What the admin can change on the public website (Admin → Website).
// Only changed values are stored; anything left empty uses the built-in text in site-content.ts.

export const SECTIONS = ["countdown", "sponsors", "gallery", "how", "who", "history", "cta", "series", "past"] as const;
export type Section = (typeof SECTIONS)[number];

/** Home-page texts the admin can rewrite, per language. */
export const TEXT_KEYS = ["howTitle", "howSub", "whoTitle", "historyTitle", "historySub", "ctaTitle", "ctaSub"] as const;
export type TextKey = (typeof TEXT_KEYS)[number];

export type Film = [year: string, name: string, text: string];
/** About page texts; empty values use the built-in text. */
export type AboutText = { lead?: string; whatTitle?: string; orgTitle?: string; what?: [string, string][]; org?: [string, string][] };
export const ABOUT_POINTS = 6;
type PerLang = { text?: Partial<Record<TextKey, string>>; steps?: [string, string][]; films?: Film[]; about?: AboutText };
export type SiteSettings = { hide?: Partial<Record<Section, boolean>>; en?: PerLang; ar?: PerLang };

export const loadSiteSettings = cache(async function loadSiteSettings(orgId?: string): Promise<SiteSettings> {
  try {
    let q = db().from("site_settings").select("data");
    if (orgId) q = q.eq("org_id", orgId);
    const { data } = await q.order("updated_at", { ascending: false }).limit(1).maybeSingle();
    return ((data as { data: SiteSettings } | null)?.data ?? {}) as SiteSettings;
  } catch (e) {
    // the public site must still render if this fails
    console.error("[site] settings failed", e instanceof Error ? e.message : e);
    return {};
  }
});

/** The public site's text with the admin's changes applied, plus which sections are shown. */
export async function siteContent(lang: Lang) {
  const s = await loadSiteSettings();
  const base = content(lang);
  const own = s[lang] ?? {};
  const text = Object.fromEntries(Object.entries(own.text ?? {}).filter(([, v]) => v?.trim())) as Partial<Record<TextKey, string>>;
  const c = {
    ...base,
    home: { ...base.home, ...text, steps: own.steps?.length ? own.steps : base.home.steps },
    premieres: { ...base.premieres, films: own.films?.length ? own.films : base.premieres.films },
    about: {
      ...base.about,
      lead: own.about?.lead || base.about.lead,
      whatTitle: own.about?.whatTitle || base.about.whatTitle,
      orgTitle: own.about?.orgTitle || base.about.orgTitle,
      what: own.about?.what?.length ? own.about.what : base.about.what,
      org: own.about?.org?.length ? own.about.org : base.about.org,
    },
  };
  const show = (k: Section) => !s.hide?.[k];
  return { c, show };
}
