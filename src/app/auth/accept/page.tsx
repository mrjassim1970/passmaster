import Link from "next/link";
import { getLang } from "@/lib/server";
import { t } from "@/lib/i18n";
import AcceptForm from "./AcceptForm";
import { Logo } from "@/components/brand";

// Landing page for invite and password-reset links: the guest sets a password here.
export default async function AcceptPage() {
  const lang = await getLang();
  const keys = ["setPassword", "newPassword", "repeatPassword", "passwordRules", "passwordsDiffer", "passwordTooShort", "save", "linkInvalid"] as const;
  const text = Object.fromEntries(keys.map((k) => [k, t(lang, k)])) as Record<(typeof keys)[number], string>;
  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold mb-6">
          <Link href="/" aria-label="PassMaster home"><Logo lang={lang} tone="dark" size={36} /></Link>
        </h1>
        <AcceptForm
          text={text}
          url={process.env.NEXT_PUBLIC_SUPABASE_URL!}
          anonKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
        />
      </div>
    </main>
  );
}
