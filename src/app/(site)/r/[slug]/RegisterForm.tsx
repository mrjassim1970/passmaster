"use client";

import { useActionState } from "react";
import { register, type RegErrorKey, type RegState } from "./actions";

type Text = {
  name: string; phone: string; phoneHelp: string; email: string; emailHelp: string; civilId: string; optional: string; civilIdHelp: string;
  consent: string; submit: string; sending: string; doneTitle: string; doneNumber: string; emailSent: string; keepNumber: string; another: string;
  errors: Record<RegErrorKey, string>;
};

export function RegisterForm({ formId, civilId, text }: { formId: string; civilId: "off" | "optional" | "required"; text: Text }) {
  const [state, action, pending] = useActionState<RegState, FormData>(register, null);

  if (state?.ok) {
    return (
      <div className="site-card space-y-4 text-center" role="status">
        <div className="site-eyebrow">{text.doneTitle}</div>
        <div className="text-sm text-white/60">{text.doneNumber}</div>
        <div className="text-6xl font-extrabold tracking-wider text-gold tabular-nums ltr">{String(state.number).padStart(4, "0")}</div>
        <p className="text-white/80">{text.keepNumber}</p>
        {state.emailSent && <p className="text-sm text-white/60">{text.emailSent.replace("{email}", state.email)}</p>}
        <button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>
          {text.another}
        </button>
      </div>
    );
  }

  const errs = state && !state.ok ? state.errors : [];
  const v = state && !state.ok ? (state.values ?? {}) : {};
  const has = (...k: RegErrorKey[]) => k.some((x) => errs.includes(x));
  const formErrors = errs.filter((e) => !["name", "phone", "email", "civilId", "civilIdRequired", "consent"].includes(e));

  return (
    <form action={action} className="site-card space-y-5" noValidate>
      <input type="hidden" name="form_id" value={formId} />
      {/* honeypot: hidden from people, bots fill it */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {formErrors.length > 0 && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          {formErrors.map((e) => text.errors[e]).join(" ")}
        </div>
      )}

      <Row label={text.name} error={has("name") ? text.errors.name : undefined}>
        <input className="site-input" name="name" required autoComplete="name" maxLength={120} defaultValue={v.name} aria-invalid={has("name")} />
      </Row>
      <Row label={text.phone} help={text.phoneHelp} error={has("phone") ? text.errors.phone : undefined}>
        <input className="site-input ltr" name="phone" type="tel" inputMode="tel" required autoComplete="tel" maxLength={20} placeholder="9xxxxxxx" defaultValue={v.phone} aria-invalid={has("phone")} />
      </Row>
      <Row label={text.email} help={text.emailHelp} error={has("email") ? text.errors.email : undefined}>
        <input className="site-input ltr" name="email" type="email" inputMode="email" required autoComplete="email" maxLength={200} placeholder="name@example.com" defaultValue={v.email} aria-invalid={has("email")} />
      </Row>
      {civilId !== "off" && (
        <Row
          label={`${text.civilId}${civilId === "optional" ? ` (${text.optional})` : ""}`}
          help={text.civilIdHelp}
          error={has("civilId") ? text.errors.civilId : has("civilIdRequired") ? text.errors.civilIdRequired : undefined}
        >
          <input className="site-input ltr tabular-nums" name="civil_id" inputMode="numeric" maxLength={14} pattern="[0-9]{12}" autoComplete="off" defaultValue={v.civil_id} aria-invalid={has("civilId", "civilIdRequired")} required={civilId === "required"} />
        </Row>
      )}
      <label className="flex items-start gap-3 text-sm text-white/80">
        <input type="checkbox" name="consent" className="mt-1 h-4 w-4 accent-[#e9b440]" required />
        <span>
          {text.consent}
          {has("consent") && <span className="mt-1 block text-red-300">{text.errors.consent}</span>}
        </span>
      </label>
      <button className="btn btn-lg btn-primary w-full" disabled={pending}>
        {pending ? text.sending : text.submit}
      </button>
    </form>
  );
}

function Row({ label, help, error, children }: { label: string; help?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-white/85">{label}</span>
      {children}
      {error ? <span className="block text-sm text-red-300">{error}</span> : help ? <span className="block text-xs text-white/45">{help}</span> : null}
    </label>
  );
}
