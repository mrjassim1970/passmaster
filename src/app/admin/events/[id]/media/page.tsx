import Image from "next/image";
import { db, must } from "@/lib/supabase";
import { canEditEvent, getLang, requireEvent } from "@/lib/server";
import { t, type Key, type Lang } from "@/lib/i18n";
import { groupMedia, mediaUrl, type MediaItem, type MediaKind } from "@/lib/media";
import { Flash } from "@/components/server";
import { MediaUpload } from "@/components/media-upload";
import { deleteMedia, updateMediaCaption } from "../../../media-actions";

const SECTIONS: { kind: MediaKind; title: Key; help: Key; multiple: boolean; box: string }[] = [
  { kind: "poster", title: "poster", help: "posterHelp", multiple: false, box: "aspect-[2/3] w-40" },
  { kind: "banner", title: "banner", help: "bannerHelp", multiple: false, box: "aspect-video w-full max-w-md" },
  { kind: "logo", title: "filmLogo", help: "filmLogoHelp", multiple: false, box: "aspect-[3/2] w-56" },
  { kind: "venue", title: "venueLogo", help: "venueLogoHelp", multiple: false, box: "aspect-[3/2] w-56" },
  { kind: "sponsor", title: "sponsorLogos", help: "sponsorLogosHelp", multiple: true, box: "aspect-[3/2] w-40" },
  { kind: "gallery", title: "gallery", help: "galleryHelp", multiple: true, box: "aspect-video w-56" },
];

export default async function MediaPage({ params, searchParams }: PageProps<"/admin/events/[id]/media">) {
  const { id } = await params;
  const sp = await searchParams;
  const { m, ev } = await requireEvent(id);
  const lang = await getLang();
  const edit = canEditEvent(m, ev.id);
  const rows = must(await db().from("event_media").select("id,kind,path,width,height,caption,sort").eq("event_id", ev.id)) as MediaItem[];
  const media = groupMedia(rows);
  const byKind: Record<MediaKind, MediaItem[]> = {
    poster: media.poster ? [media.poster] : [],
    banner: media.banner ? [media.banner] : [],
    logo: media.logo ? [media.logo] : [],
    venue: media.venue ? [media.venue] : [],
    sponsor: media.sponsors,
    gallery: media.gallery,
  };
  const labels = (multiple: boolean, captionLabel?: string) => ({
    choose: t(lang, multiple ? "chooseImages" : "chooseImage"),
    uploading: t(lang, "uploading"),
    failed: t(lang, "uploadFailed"),
    badType: t(lang, "badFileType"),
    tooBig: t(lang, "fileTooBig"),
    captionLabel,
  });

  return (
    <div className="space-y-4">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <p className="text-sm text-muted">{t(lang, "mediaIntro")}</p>
      {SECTIONS.map((s) => {
        const items = byKind[s.kind];
        const captionKey: Key | undefined = s.kind === "sponsor" ? "sponsorNameLabel" : s.kind === "gallery" ? "captionLabel" : undefined;
        return (
          <section key={s.kind} className="card space-y-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="me-auto">
                <h3 className="font-semibold">{t(lang, s.title)}</h3>
                <p className="text-sm text-muted">{t(lang, s.help)}</p>
              </div>
              {edit && (
                <MediaUpload
                  eventId={ev.id}
                  kind={s.kind}
                  multiple={s.multiple}
                  primary={!items.length || s.multiple}
                  labels={labels(s.multiple, captionKey && t(lang, captionKey))}
                />
              )}
            </div>
            {items.length ? (
              <div className="flex flex-wrap gap-4">
                {items.map((it) => (
                  <Tile key={it.id} item={it} box={s.box} lang={lang} eventId={ev.id} edit={edit} captionLabel={captionKey && t(lang, captionKey)} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">{t(lang, "emptyList")}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Tile({ item, box, lang, eventId, edit, captionLabel }: { item: MediaItem; box: string; lang: Lang; eventId: string; edit: boolean; captionLabel?: string }) {
  return (
    <div className="space-y-2">
      <a
        href={mediaUrl(item.path)}
        target="_blank"
        rel="noopener noreferrer"
        className={`relative block overflow-hidden rounded-lg border border-line bg-[repeating-conic-gradient(#8881_0_25%,transparent_0_50%)] bg-[length:16px_16px] ${box}`}
      >
        <Image src={mediaUrl(item.path)} alt={item.caption ?? ""} fill sizes="448px" className="object-contain" />
      </a>
      {item.width && item.height && (
        <div className="text-xs text-muted ltr">
          {item.width}×{item.height}
        </div>
      )}
      {captionLabel && edit && (
        <form action={updateMediaCaption} className="flex gap-1">
          <input type="hidden" name="event_id" value={eventId} />
          <input type="hidden" name="media_id" value={item.id} />
          <input className="input py-1 text-sm w-32" name="caption" defaultValue={item.caption ?? ""} placeholder={captionLabel} aria-label={captionLabel} maxLength={120} />
          <button className="btn btn-sm">{t(lang, "save")}</button>
        </form>
      )}
      {!edit && item.caption && <div className="text-sm">{item.caption}</div>}
      {edit && (
        <form action={deleteMedia}>
          <input type="hidden" name="event_id" value={eventId} />
          <input type="hidden" name="media_id" value={item.id} />
          <button className="btn btn-sm btn-danger">{t(lang, "remove")}</button>
        </form>
      )}
    </div>
  );
}
