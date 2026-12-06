import Link from "next/link";
import { getLang } from "@/lib/server";
import { t } from "@/lib/i18n";
import { Field, Flash, LangToggle } from "@/components/server";
import { forgotPassword, signIn } from "./actions";
import { Logo } from "@/components/brand";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const lang = await getLang();
  const sp = await searchParams;
  const err = sp.err === "notMember" ? "k:notMember" : (sp.err as string | undefined);
  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">
            <Link href="/" aria-label="PassMaster home"><Logo lang={lang} tone="dark" size={36} /></Link>
          </h1>
          <LangToggle lang={lang} />
        </div>
        <Flash lang={lang} msg={sp.msg as string | undefined} err={err} />
        <form action={signIn} className="card space-y-3">
          <Field label={t(lang, "email")}>
            <input className="input ltr" name="email" type="email" required autoComplete="email" />
          </Field>
          <Field label={t(lang, "password")}>
            <input className="input ltr" name="password" type="password" required autoComplete="current-password" />
          </Field>
          <button className="btn btn-primary w-full" type="submit">
            {t(lang, "signIn")}
          </button>
        </form>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted">{t(lang, "forgotPassword")}</summary>
          <form action={forgotPassword} className="card mt-2 space-y-3">
            <Field label={t(lang, "email")}>
              <input className="input ltr" name="email" type="email" required />
            </Field>
            <button className="btn w-full" type="submit">
              {t(lang, "sendResetLink")}
            </button>
          </form>
        </details>
      </div>
    </main>
  );
}
