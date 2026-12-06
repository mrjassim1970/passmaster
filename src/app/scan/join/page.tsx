import Link from "next/link";
import { getLang } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { LangToggle } from "@/components/server";
import { joinGate } from "./actions";
import { Logo } from "@/components/brand";

export default async function JoinPage({ searchParams }: PageProps<"/scan/join">) {
  const lang = await getLang();
  const sp = await searchParams;
  const code = String(sp.code ?? "").replace(/\D/g, "").slice(0, 6);
  const err = typeof sp.err === "string" ? t(lang, sp.err as Key) : null;
  return (
    <main className="flex-1 flex items-center justify-center p-6 bg-[#16161a] text-white">
      <div className="w-full max-w-xs space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg">
            <Link href="/" aria-label="PassMaster home"><Logo lang={lang} tone="light" size={32} /></Link>
          </span>
          <LangToggle lang={lang} className="btn btn-sm btn-ghost" />
        </div>
        <h1 className="text-xl font-semibold">{t(lang, "joinGate")}</h1>
        {err && <p className="text-red-300 text-sm">{err}</p>}
        <form action={joinGate} className="space-y-3">
          <label className="block">
            <span className="label text-white/60">{t(lang, "pin")}</span>
            <input
              className="input text-center text-3xl tracking-[0.4em] font-mono text-black ltr"
              name="pin"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              defaultValue={code}
              required
              autoComplete="off"
            />
          </label>
          <label className="block">
            <span className="label text-white/60">{t(lang, "yourFirstName")}</span>
            <input className="input text-black" name="name" required maxLength={40} autoFocus={!!code} />
          </label>
          <button className="btn btn-primary w-full text-lg py-3" type="submit">
            {t(lang, "join")}
          </button>
        </form>
      </div>
    </main>
  );
}
