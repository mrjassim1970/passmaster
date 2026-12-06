"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/supabase";
import { audit, requireMember, type Member } from "@/lib/server";
import { localInputToIso } from "@/lib/time";
import { sendEmail } from "@/lib/email";
import { canManageForms, confirmationEmail, REG_FORM_COLS, type RegForm, type Registration } from "@/lib/registration";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => s(fd, k) || null;
const enc = encodeURIComponent;
const TZ = "Asia/Kuwait";

function done(path: string, msg?: string, isErr = false): never {
  revalidatePath(path);
  redirect(msg ? `${path}?${isErr ? "err" : "msg"}=${enc(msg)}` : path);
}


async function requireManager() {
  const m = await requireMember();
  if (!canManageForms(m)) throw new Error("Not allowed");
  return m;
}

async function ownForm(m: Member, id: string): Promise<RegForm> {
  const f = must(await db().from("registration_forms").select(REG_FORM_COLS).eq("id", id).eq("org_id", m.orgId).maybeSingle()) as RegForm | null;
  if (!f) redirect("/admin/forms");
  return f;
}

function fields(fd: FormData) {
  const cap = parseInt(s(fd, "capacity"), 10);
  const civil = s(fd, "civil_id");
  return {
    title: s(fd, "title"),
    title_ar: opt(fd, "title_ar"),
    intro: opt(fd, "intro"),
    intro_ar: opt(fd, "intro_ar"),
    event_date: localInputToIso(s(fd, "event_date"), TZ),
    location: opt(fd, "location"),
    civil_id: (["off", "optional", "required"].includes(civil) ? civil : "optional") as RegForm["civil_id"],
    capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
    closes_at: localInputToIso(s(fd, "closes_at"), TZ),
  };
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export async function createForm(fd: FormData) {
  const m = await requireManager();
  const slug = s(fd, "slug").toLowerCase();
  if (!SLUG.test(slug)) done("/admin/forms", "k:slugBad", true);
  const f = fields(fd);
  if (!f.title) done("/admin/forms", "k:formTitleEn", true);
  const { data, error } = await db()
    .from("registration_forms")
    .insert({ ...f, org_id: m.orgId, slug, time_zone: TZ, created_by: m.email })
    .select("id")
    .single();
  if (error) done("/admin/forms", error.code === "23505" ? "k:slugTaken" : error.message, true);
  await audit(m.orgId, m.email, "form.create", { entity: "registration_form", entityId: data.id, details: { slug } });
  redirect(`/admin/forms/${data.id}`);
}

export async function updateForm(fd: FormData) {
  const m = await requireManager();
  const form = await ownForm(m, s(fd, "form_id"));
  const path = `/admin/forms/${form.id}`;
  const slug = s(fd, "slug").toLowerCase();
  if (!SLUG.test(slug)) done(path, "k:slugBad", true);
  const f = fields(fd);
  if (!f.title) done(path, "k:formTitleEn", true);
  const { error } = await db().from("registration_forms").update({ ...f, slug }).eq("id", form.id);
  if (error) done(path, error.code === "23505" ? "k:slugTaken" : error.message, true);
  await audit(m.orgId, m.email, "form.update", { entity: "registration_form", entityId: form.id, details: { ...f, slug } });
  done(path, "k:saved");
}

export async function setFormStatus(fd: FormData) {
  const m = await requireManager();
  const form = await ownForm(m, s(fd, "form_id"));
  const status = s(fd, "status") === "open" ? "open" : "closed";
  must(await db().from("registration_forms").update({ status }).eq("id", form.id));
  await audit(m.orgId, m.email, `form.${status}`, { entity: "registration_form", entityId: form.id });
  done(`/admin/forms/${form.id}`, "k:saved");
}

export async function deleteForm(fd: FormData) {
  const m = await requireManager();
  const form = await ownForm(m, s(fd, "form_id"));
  const { count } = await db().from("registrations").select("id", { count: "exact", head: true }).eq("form_id", form.id);
  if (count) done(`/admin/forms/${form.id}`, "k:formHasRegs", true);
  must(await db().from("registration_forms").delete().eq("id", form.id));
  await audit(m.orgId, m.email, "form.delete", { entity: "registration_form", entityId: form.id, details: { slug: form.slug } });
  done("/admin/forms", "k:regDeleted");
}

async function ownRegistration(m: Member, fd: FormData) {
  const form = await ownForm(m, s(fd, "form_id"));
  const r = must(
    await db().from("registrations").select("id, number, name, phone, email, civil_id, language, status, email_status, created_at").eq("id", s(fd, "reg_id")).eq("form_id", form.id).maybeSingle(),
  ) as Registration | null;
  if (!r) redirect(`/admin/forms/${form.id}`);
  return { form, r };
}

export async function cancelRegistration(fd: FormData) {
  const m = await requireManager();
  const { form, r } = await ownRegistration(m, fd);
  must(await db().from("registrations").update({ status: "cancelled" }).eq("id", r.id));
  await audit(m.orgId, m.email, "registration.cancel", { entity: "registration", entityId: r.id, details: { form: form.slug, number: r.number } });
  done(`/admin/forms/${form.id}`, "k:regCancelled");
}

export async function resendConfirmation(fd: FormData) {
  const m = await requireManager();
  const { form, r } = await ownRegistration(m, fd);
  const status = await sendEmail({ to: r.email, ...confirmationEmail(form, r) });
  await db().from("registrations").update({ email_status: status }).eq("id", r.id);
  await audit(m.orgId, m.email, "registration.email", { entity: "registration", entityId: r.id, details: { status } });
  done(`/admin/forms/${form.id}`, status === "sent" ? "k:emailResent" : "k:emailFailedMsg", status !== "sent");
}
