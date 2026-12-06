import { setLang } from "@/app/actions/lang";
import { t, type Key, type Lang } from "@/lib/i18n";

export function LangToggle({ lang, className = "btn btn-sm" }: { lang: Lang; className?: string }) {
  const other: Lang = lang === "ar" ? "en" : "ar";
  return (
    <form action={setLang}>
      <input type="hidden" name="lang" value={other} />
      <button className={className} type="submit">
        {other === "ar" ? "العربية" : "English"}
      </button>
    </form>
  );
}

/** Shows ?msg= / ?err= feedback set by server actions. Values are i18n keys or plain text. */
export function Flash({ lang, msg, err }: { lang: Lang; msg?: string; err?: string }) {
  const show = (v: string) => (v.startsWith("k:") ? t(lang, v.slice(2) as Key) : v);
  if (!msg && !err) return null;
  return (
    <div className={`rounded-lg px-3 py-2 text-sm mb-4 ${err ? "bg-red-50 text-red-800 border border-red-200" : "bg-green-50 text-green-800 border border-green-200"}`}>
      {show(err ?? msg ?? "")}
    </div>
  );
}

export function Field({ label, children, help }: { label: string; children: React.ReactNode; help?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {help && <span className="block text-xs text-muted mt-1">{help}</span>}
    </label>
  );
}

export function StatusPill({ lang, status }: { lang: Lang; status: string }) {
  const map: Record<string, [string, Key]> = {
    active: ["pill-blue", "valid"],
    checked_in: ["pill-green", "checkedIn"],
    cancelled: ["pill-red", "cancelled"],
  };
  const [cls, key] = map[status] ?? ["", "valid"];
  return <span className={`pill ${cls}`}>{t(lang, key)}</span>;
}
