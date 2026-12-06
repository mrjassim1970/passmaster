import { t, type Lang } from "@/lib/i18n";
import { isoToLocalInput } from "@/lib/time";
import { Field } from "@/components/server";
import type { RegForm } from "@/lib/registration";

/** The settings fields shared by "new form" and "edit form". */
export function FormFields({ lang, f, disabled }: { lang: Lang; f?: RegForm; disabled?: boolean }) {
  const tz = f?.time_zone ?? "Asia/Kuwait";
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
      <Field label={t(lang, "formTitleEn")}>
        <input className="input" name="title" required maxLength={120} defaultValue={f?.title} placeholder="Walkathon 2026" />
      </Field>
      <Field label={t(lang, "formTitleAr")}>
        <input className="input" name="title_ar" dir="rtl" maxLength={120} defaultValue={f?.title_ar ?? ""} />
      </Field>
      <Field label={t(lang, "slugLabel")} help={t(lang, "slugHelp")}>
        <input className="input ltr lowercase" name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" maxLength={40} defaultValue={f?.slug} placeholder="walkathon-2026" />
      </Field>
      <Field label={t(lang, "regLocation")}>
        <input className="input" name="location" maxLength={160} defaultValue={f?.location ?? ""} placeholder="Shuwaikh Beach" />
      </Field>
      <Field label={t(lang, "introEn")}>
        <textarea className="input" name="intro" rows={3} maxLength={2000} defaultValue={f?.intro ?? ""} />
      </Field>
      <Field label={t(lang, "introAr")}>
        <textarea className="input" name="intro_ar" dir="rtl" rows={3} maxLength={2000} defaultValue={f?.intro_ar ?? ""} />
      </Field>
      <Field label={t(lang, "regEventDate")}>
        <input className="input ltr" name="event_date" type="datetime-local" defaultValue={isoToLocalInput(f?.event_date, tz)} />
      </Field>
      <Field label={t(lang, "civilIdField")}>
        <select className="input" name="civil_id" defaultValue={f?.civil_id ?? "optional"}>
          <option value="off">{t(lang, "civilOff")}</option>
          <option value="optional">{t(lang, "civilOptional")}</option>
          <option value="required">{t(lang, "civilRequired")}</option>
        </select>
      </Field>
      <Field label={t(lang, "regCapacity")} help={t(lang, "regCapacityHelp")}>
        <input className="input ltr" name="capacity" type="number" min={1} max={100000} defaultValue={f?.capacity ?? ""} />
      </Field>
      <Field label={t(lang, "regClosesAt")} help={t(lang, "regClosesHelp")}>
        <input className="input ltr" name="closes_at" type="datetime-local" defaultValue={isoToLocalInput(f?.closes_at, tz)} />
      </Field>
    </fieldset>
  );
}
