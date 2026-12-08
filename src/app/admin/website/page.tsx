import { redirect } from "next/navigation";
import Image from "next/image";
import { getLang, can, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { content } from "@/lib/site-content";
import { ABOUT_POINTS, loadSiteSettings, TEXT_KEYS, type Section } from "@/lib/site-settings";
import { loadPastRows, pastImageUrl } from "@/lib/past-events";
import { MediaUpload } from "@/components/media-upload";
import { addPast, deletePast, removePastImage, savePast } from "../past-actions";
import { Flash } from "@/components/server";
import { ConfirmButton } from "@/components/client";
import { resetWebsite, saveWebsite } from "../website-actions";

const HOME: Section[] = ["countdown", "sponsors", "gallery", "how", "who", "history", "cta"];
const PREMIERES: Section[] = ["past"];
const LONG = new Set(["howSub", "historySub", "ctaSub"]);

export default async function WebsitePage({ searchParams }: PageProps<"/admin/website">) {
  const m = await requireMember();
  if (!can(m, "website")) redirect("/admin");
  const lang = await getLang();
  const sp = await searchParams;
  const s = await loadSiteSettings(m.orgId);
  const past = await loadPastRows(m.orgId);
  const upLabels = (multiple: boolean) => ({
    choose: L(multiple ? "chooseImages" : "chooseImage"),
    uploading: L("uploading"),
    failed: L("uploadFailed"),
    badType: L("badFileType"),
    tooBig: L("fileTooBig"),
  });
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

              <div className="space-y-3 border-t border-line pt-4">
                <h3 className="font-semibold">{L("wsAbout")}</h3>
                <label className="block">
                  <span className="label">{L("wsAboutLead")}</span>
                  <textarea className="input" dir={dir} rows={3} name={`${lg}_about_lead`} defaultValue={own.about?.lead ?? ""} placeholder={base.about.lead} />
                </label>
                <p className="text-sm text-muted">{L("wsPointsHelp")}</p>
                {(
                  [
                    ["what", "wsAboutBuyers", "whatTitle"],
                    ["org", "wsAboutOrg", "orgTitle"],
                  ] as const
                ).map(([key, label, titleKey]) => {
                  const list = own.about?.[key]?.length ? own.about[key]! : base.about[key];
                  return (
                    <div key={key} className="space-y-2">
                      <label className="block">
                        <span className="label">{L(label)}</span>
                        <input className="input" dir={dir} name={`${lg}_about_${titleKey}`} defaultValue={own.about?.[titleKey] ?? ""} placeholder={base.about[titleKey]} />
                      </label>
                      {Array.from({ length: ABOUT_POINTS }, (_, i) => (
                        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr]">
                          <input className="input" dir={dir} name={`${lg}_${key}${i}_h`} defaultValue={list[i]?.[0] ?? ""} placeholder={L("wsPoint", { n: i + 1 })} aria-label={L("wsPoint", { n: i + 1 })} />
                          <input className="input" dir={dir} name={`${lg}_${key}${i}_p`} defaultValue={list[i]?.[1] ?? ""} placeholder={L("wsPointText", { n: i + 1 })} aria-label={L("wsPointText", { n: i + 1 })} />
                        </div>
                      ))}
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

      <section id="past" className="card scroll-mt-20 space-y-4">
        <div>
          <h2 className="font-semibold">{L("wsPast")}</h2>
          <p className="text-sm text-muted">{L("wsPastHelp")}</p>
        </div>
        {past.map((p) => (
          <div key={p.id} className="space-y-4 rounded-xl border border-line p-4">
            <form action={savePast} className="space-y-3">
              <input type="hidden" name="id" value={p.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
                <label className="block">
                  <span className="label">{L("wsPastName")}</span>
                  <input className="input" name="title" defaultValue={p.title} required maxLength={160} />
                </label>
                <label className="block">
                  <span className="label">{L("wsPastOrder")}</span>
                  <input className="input" name="sort" type="number" min={0} max={999} defaultValue={p.sort} />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["en", "ar"] as const).map((lg) => (
                  <div key={lg} className="space-y-2">
                    <div className="text-sm font-semibold text-muted">{L(lg === "en" ? "wsEnglish" : "wsArabic")}</div>
                    {(
                      [
                        ["when", "wsPastWhen"],
                        ["venue", "wsPastVenue"],
                        ["partner", "wsPastPartner"],
                      ] as const
                    ).map(([f, label]) => (
                      <label key={f} className="block">
                        <span className="label">{L(label)}</span>
                        <input className="input" dir={lg === "ar" ? "rtl" : "ltr"} name={`${f}_${lg}`} defaultValue={p[`${f}_${lg}`] ?? ""} />
                      </label>
                    ))}
                    <label className="block">
                      <span className="label">{L("wsPastText")}</span>
                      <textarea className="input" dir={lg === "ar" ? "rtl" : "ltr"} rows={3} name={`text_${lg}`} defaultValue={p[`text_${lg}`] ?? ""} />
                    </label>
                  </div>
                ))}
              </div>
              <button className="btn btn-sm btn-primary" type="submit">{L("save")}</button>
            </form>

            <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-[10rem_1fr]">
              <div className="space-y-2">
                <div className="text-sm font-semibold">{L("wsPastPoster")}</div>
                {p.poster && (
                  <div className="relative aspect-[2/3] w-32 overflow-hidden rounded-lg border border-line">
                    <Image src={pastImageUrl(p.poster)} alt="" fill sizes="128px" className="object-cover" />
                  </div>
                )}
                <MediaUpload pastId={p.id} kind="poster" labels={upLabels(false)} primary={!p.poster} />
                {p.poster && (
                  <form action={removePastImage}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="kind" value="poster" />
                    <button className="btn btn-sm btn-danger" type="submit">{L("remove")}</button>
                  </form>
                )}
              </div>
              <div className="space-y-2">
                <div className="text-sm font-semibold">{L("wsPastPhotos")}</div>
                {p.photos.length > 0 && (
                  <ul className="flex flex-wrap gap-3">
                    {p.photos.map((ph) => (
                      <li key={ph.path} className="space-y-1">
                        <div className="relative aspect-square w-28 overflow-hidden rounded-lg border border-line">
                          <Image src={pastImageUrl(ph.path)} alt="" fill sizes="112px" className="object-cover" />
                        </div>
                        <form action={removePastImage}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="kind" value="photo" />
                          <input type="hidden" name="path" value={ph.path} />
                          <button className="btn btn-sm btn-danger w-full" type="submit">{L("remove")}</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}
                <MediaUpload pastId={p.id} kind="photo" multiple labels={upLabels(true)} primary={false} />
              </div>
            </div>

            <form action={deletePast} className="border-t border-line pt-3">
              <input type="hidden" name="id" value={p.id} />
              <ConfirmButton label={L("wsPastDelete")} question={L("wsPastDeleteQ")} className="btn btn-sm btn-danger" />
            </form>
          </div>
        ))}
        <form action={addPast} className="flex flex-wrap items-end gap-2">
          <label className="block flex-1">
            <span className="label">{L("wsPastName")}</span>
            <input className="input" name="title" required maxLength={160} />
          </label>
          <button className="btn btn-primary" type="submit">{L("wsPastAdd")}</button>
        </form>
      </section>

      {Object.keys(s).length > 0 && (
        <form action={resetWebsite} className="border-t border-line pt-4">
          <ConfirmButton label={L("wsReset")} question={L("wsResetQ")} className="btn btn-sm btn-danger" />
        </form>
      )}
    </div>
  );
}
