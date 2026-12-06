"use server";

import { db } from "@/lib/supabase";
import { clientIp, getLang, rateLimit } from "@/lib/server";
import { sendEmail } from "@/lib/email";
import { confirmationEmail, normalizeCivilId, normalizePhone, REG_FORM_COLS, validEmail, type RegForm } from "@/lib/registration";

export type RegErrorKey =
  | "name" | "phone" | "email" | "civilId" | "civilIdRequired" | "consent"
  | "duplicate_phone" | "duplicate_civil_id" | "closed" | "full" | "tooMany" | "generic";

export type RegState =
  | { ok: true; number: number; email: string; emailSent: boolean }
  | { ok: false; errors: RegErrorKey[]; values?: Record<string, string> }
  | null;

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function register(_prev: RegState, fd: FormData): Promise<RegState> {
  const values = { name: s(fd, "name"), phone: s(fd, "phone"), email: s(fd, "email"), civil_id: s(fd, "civil_id") };
  // bots fill the hidden field; pretend nothing happened
  if (s(fd, "website")) return { ok: false, errors: ["generic"], values };

  const ip = await clientIp();
  if (!(await rateLimit(`reg:${ip}`, 12, 600))) return { ok: false, errors: ["tooMany"], values };

  const { data } = await db().from("registration_forms").select(REG_FORM_COLS).eq("id", s(fd, "form_id")).maybeSingle();
  const form = data as RegForm | null;
  if (!form) return { ok: false, errors: ["generic"], values };

  const errors: RegErrorKey[] = [];
  const name = values.name.replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 120) errors.push("name");
  const phone = normalizePhone(values.phone);
  if (!phone) errors.push("phone");
  const email = values.email.toLowerCase();
  if (!validEmail(email)) errors.push("email");
  let civil: string | null = null;
  if (form.civil_id !== "off") {
    const c = normalizeCivilId(values.civil_id);
    if (c === false) errors.push("civilId");
    else if (c === null && form.civil_id === "required") errors.push("civilIdRequired");
    else civil = c;
  }
  if (fd.get("consent") !== "on") errors.push("consent");
  if (errors.length) return { ok: false, errors, values };

  const lang = await getLang();
  const { data: res, error } = await db().rpc("pm_register", {
    p_form: form.id,
    p_name: name,
    p_phone: phone,
    p_email: email,
    p_civil_id: civil,
    p_lang: lang,
  });
  const r = res as { ok: boolean; number?: number; id?: string; error?: RegErrorKey } | null;
  if (error || !r) {
    // two people pressing at the same moment with the same phone hit the unique index
    if (error?.code === "23505") return { ok: false, errors: [error.message.includes("civil") ? "duplicate_civil_id" : "duplicate_phone"], values };
    console.error("register failed", error);
    return { ok: false, errors: ["generic"], values };
  }
  if (!r.ok) return { ok: false, errors: [r.error ?? "generic"], values };

  const mail = confirmationEmail(form, { name, number: r.number!, language: lang });
  const status = await sendEmail({ to: email, ...mail });
  await db().from("registrations").update({ email_status: status }).eq("id", r.id!);

  return { ok: true, number: r.number!, email, emailSent: status === "sent" };
}
