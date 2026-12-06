import Link from "next/link";
import { getLang } from "@/lib/server";
import { t } from "@/lib/i18n";
import { LangToggle } from "@/components/server";
import { AuthLinkForwarder } from "@/components/client";

export default async function Home() {
  const lang = await getLang();
  return (
    <main className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-6 bg-[#16161a] text-white">
      <AuthLinkForwarder />
      <div className="absolute top-4 end-4">
        <LangToggle lang={lang} />
      </div>
      <h1 className="text-4xl font-bold tracking-tight">
        Pass<span className="text-brand">Master</span>
      </h1>
      <p className="text-white/70">{t(lang, "tagline")}</p>
      <div className="flex gap-3">
        <Link href="/login" className="btn btn-primary">
          {t(lang, "staffSignIn")}
        </Link>
        <Link href="/scan" className="btn">
          {t(lang, "doorScanner")}
        </Link>
      </div>
    </main>
  );
}
