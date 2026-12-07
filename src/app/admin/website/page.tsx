import { redirect } from "next/navigation";
import { getLang, can, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { content } from "@/lib/site-content";
import { loadSiteSettings, TEXT_KEYS, type Section } from "@/lib/site-settings";
import { Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { resetWebsite, saveWebsite } from "../website-actions";

const HOME: Section[] = ["countdown", "sponsors", "gallery", "how", "who", "history", "cta"];
const PREMIERES: Section[] = ["past", "series"];
const LONG = new Set(["howSub", "historySub", "ctaSub"]);

export default async function WebsitePage({ searchParams }: PageProps<"/admin/website">) {
  const m = await requireMember();
  if (!can(m, "website")) redirect("/admin");
  const lang = await getLang();
  const sp = await searchParams;
  const s = await loadSiteSettings(m.orgId);
  const L = (k: Key, v?: Record<string, string | number>) => t(lang, k, v);

  return (
    <div className="space-y-6">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 space-y-1">
          <h1 className="text-2xl font-bold">{L("wsNav")}</h1>
          <p className="max-w-2xl text-sm text-muted">{L("wsIntro")}</p>
        </div>
        <a href="/" target="_blank" rel="noopener" className="btn btn-sm">
          {L("wsView")} ↗
        </a>
      </div>

      <form action={saveWebsite} className="space-y-6">
        <section className="card space-y-4">
          <div>
            <h2 className="font-semibold">{L("wsSections")}</h2>
            <p className="text-sm text-muted">{L("wsSectionsHelp")}</p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            {(
              [
                ["wsHome", HOME],
                ["wsPremieres", PREMIERES],
              ] as const
            ).map(([title, list]) => (
              <div key={title} className="space-y-2">
                <div className="text-sm font-semibold text-muted">{L(title)}</div>
                {list.map((k) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name={`show_${k}`} defaultChecked={!s.hide?.[k]} className="h-4 w-4" />
                    <span>{L(`ws_${k}` as Key)}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </section>

        {(["en", "ar"] as const).map((lg) => {
          const base = content(lg);
          const own = s[lg] ?? {};
          const dir = lg === "ar" ? "rtl" : "ltr";
          return (
            <section key={lg} className="card space-y-4">
              <h2 className="font-semibold">
                {L("wsTexts")} · {L(lg === "en" ? "wsEnglish" : "wsArabic")}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {TEXT_KEYS.map((k) => (
                  <label key={k} className={`block ${LONG.has(k) ? "sm:col-span-2" : ""}`}>
                    <span className="label">{L(`ws_${k}` as Key)}</span>
                    {LONG.has(k) ? (
                      <textarea className="input" dir={dir} rows={2} name={`${lg}_${k}`} defaultValue={own.text?.[k] ?? ""} placeholder={base.home[k]} />
                    ) : (
                      <input className="input" dir={dir} name={`${lg}_${k}`} defaultValue={own.text?.[k] ?? ""} placeholder={base.home[k]} />
                    )}
                  </label>
                ))}
                {[0, 1, 2].map((i) => (
                  <div key={i} className="grid gap-2 sm:col-span-2 sm:grid-cols-[1fr_2fr]">
                    <label className="block">
                      <span className="label">{L("wsStep", { n: i + 1 })}</span>
                      <input className="input" dir={dir} name={`${lg}_step${i}_h`} defaultValue={(own.steps ?? base.home.steps)[i][0]} placeholder={base.home.steps[i][0]} />
                    </label>
                    <label className="block">
                      <span className="label">{L("wsStepText", { n: i + 1 })}</span>
                      <input className="input" dir={dir} name={`${lg}_step${i}_p`} defaultValue={(own.steps ?? base.home.steps)[i][1]} placeholder={base.home.steps[i][1]} />
                    </label>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-line pt-4">
                <h3 className="font-semibold">{L("wsFilms")}</h3>
                <p className="text-sm text-muted">{L("wsFilmsHelp")}</p>
                <div className="hidden gap-2 text-xs text-muted sm:grid sm:grid-cols-[5rem_1fr_2fr]">
                  <span>{L("wsYear")}</span>
                  <span>{L("wsFilmName")}</span>
                  <span>{L("wsFilmText")}</span>
                </div>
                {Array.from({ length: 6 }, (_, i) => {
                  const f = (own.films?.length ? own.films : base.premieres.films)[i];

                  return (
                    <div key={i} className="grid gap-2 sm:grid-cols-[5rem_1fr_2fr]">
                      <input className="input ltr" name={`${lg}_film${i}_y`} defaultValue={f?.[0] ?? ""} placeholder={L("wsYear")} maxLength={12} />
                      <input className="input" dir={dir} name={`${lg}_film${i}_n`} defaultValue={f?.[1] ?? ""} placeholder={L("wsFilmName")} />
                      <input className="input" dir={dir} name={`${lg}_film${i}_t`} defaultValue={f?.[2] ?? ""} placeholder={L("wsFilmText")} />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" type="submit">
            {L("save")}
          </button>
        </div>
      </form>

      {Object.keys(s).length > 0 && (
        <form action={resetWebsite} className="border-t border-line pt-4">
          <ConfirmButton label={L("wsReset")} question={L("wsResetQ")} className="btn btn-sm btn-danger" />
        </form>
      )}
    </div>
  );
}
