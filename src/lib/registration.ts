import "server-only";
import { escHtml } from "./email";
import { fmt } from "./time";
import { siteUrl, type Member } from "./server";

export type RegForm = {
  id: string; org_id: string; event_id: string | null; slug: string; title: string; title_ar: string | null;
  intro: string | null; intro_ar: string | null; event_date: string | null; location: string | null;
  civil_id: "off" | "optional" | "required"; capacity: number | null; closes_at: string | null;
  status: "open" | "closed"; time_zone: string; created_at: string;
};
export type Registration = {
  id: string; number: number; name: string; phone: string; email: string; civil_id: string | null; language: "en" | "ar";
  status: "registered" | "cancelled"; email_status: "pending" | "sent" | "failed" | "skipped"; created_at: string;
};

export const REG_FORM_COLS = "id, org_id, event_id, slug, title, title_ar, intro, intro_ar, event_date, location, civil_id, capacity, closes_at, status, time_zone, created_at";

/** Phone to international form. 8 digits = Kuwait (+965). Returns null when it doesn't look like a phone number. */
export function normalizePhone(raw: string): string | null {
  let s = raw.replace(/[\s\-().]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^\d{8}$/.test(s)) s = "+965" + s;
  else if (/^965\d{8}$/.test(s)) s = "+" + s;
  return /^\+\d{8,15}$/.test(s) ? s : null;
}

/** Civil ID: exactly 12 digits (Arabic digits accepted). "" → null (not given). Returns false when invalid. */
export function normalizeCivilId(raw: string): string | null | false {
  const s = raw.replace(/\s/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (!s) return null;
  return /^\d{12}$/.test(s) ? s : false;
}

export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 200;

export const formTitle = (f: RegForm, lang: "en" | "ar") => (lang === "ar" && f.title_ar ? f.title_ar : f.title);
export const formIntro = (f: RegForm, lang: "en" | "ar") => (lang === "ar" && f.intro_ar ? f.intro_ar : f.intro);
export const regNumber = (n: number) => String(n).padStart(4, "0");
export const maskCivilId = (s: string | null) => (s ? `••••••••${s.slice(-4)}` : "");

/** Is the form taking registrations right now? */
export const formIsOpen = (f: RegForm) => f.status === "open" && (!f.closes_at || new Date(f.closes_at) > new Date());

/** The confirmation email, in the language the person registered in. */
export function confirmationEmail(f: RegForm, r: { name: string; number: number; language: "en" | "ar" }) {
  const ar = r.language === "ar";
  const title = formTitle(f, r.language);
  const when = f.event_date ? fmt(f.event_date, f.time_zone, r.language) : "";
  const no = regNumber(r.number);
  const url = `${siteUrl()}/r/${f.slug}`;
  const subject = ar ? `تم تسجيلك: ${title} (رقم ${no})` : `You're registered: ${title} (No. ${no})`;
  const lines = ar
    ? [`مرحباً ${r.name}،`, `تم تسجيلك في ${title}.`, `رقم التسجيل: ${no}`, when && `الموعد: ${when}`, f.location && `المكان: ${f.location}`, "يرجى الاحتفاظ بهذا البريد وإظهار رقم التسجيل عند الوصول.", "PassMaster"]
    : [`Hello ${r.name},`, `You're registered for ${title}.`, `Registration number: ${no}`, when && `When: ${when}`, f.location && `Where: ${f.location}`, "Please keep this email and show your registration number when you arrive.", "PassMaster"];
  const text = lines.filter(Boolean).join("\n\n") + `\n\n${url}`;
  const dir = ar ? "rtl" : "ltr";
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:#6b6b76;font-size:14px">${escHtml(k)}</td><td style="padding:6px 0;font-size:14px;font-weight:600;text-align:${ar ? "left" : "right"}">${escHtml(v)}</td></tr>`;
  const html = `<!doctype html><html lang="${r.language}" dir="${dir}"><body style="margin:0;background:#f4f3f0;font-family:Arial,Helvetica,sans-serif;color:#16161a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3f0;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e3e1dc" dir="${dir}">
<tr><td style="background:#0b0b0f;padding:20px 24px;font-size:20px;font-weight:800;color:#ffffff" dir="ltr">Pass<span style="color:#e9b440">Master</span></td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 8px;font-size:16px">${escHtml(ar ? `مرحباً ${r.name}،` : `Hello ${r.name},`)}</p>
<p style="margin:0 0 20px;font-size:16px">${escHtml(ar ? `تم تسجيلك في ${title}.` : `You're registered for ${title}.`)}</p>
<div style="text-align:center;background:#fbf3df;border:1px solid #e9b440;border-radius:12px;padding:16px;margin:0 0 20px">
<div style="font-size:12px;letter-spacing:2px;color:#7a5a12">${ar ? "رقم التسجيل" : "REGISTRATION NUMBER"}</div>
<div style="font-size:40px;font-weight:800;color:#16161a;letter-spacing:2px" dir="ltr">${no}</div></div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${when ? row(ar ? "الموعد" : "When", when) : ""}${f.location ? row(ar ? "المكان" : "Where", f.location) : ""}</table>
<p style="margin:20px 0 0;font-size:14px;color:#6b6b76">${ar ? "يرجى الاحتفاظ بهذا البريد وإظهار رقم التسجيل عند الوصول." : "Please keep this email and show your registration number when you arrive."}</p>
</td></tr></table>
<p style="font-size:12px;color:#9a9aa3;margin:16px 0 0"><a href="${escHtml(url)}" style="color:#9a9aa3">${escHtml(url.replace(/^https?:\/\//, ""))}</a></p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Org admins and event managers with access to every event can create and edit forms; others can only look. */
export const canManageForms = (m: Member) => m.role === "org_admin" || (m.role === "event_manager" && m.eventIds === null);
