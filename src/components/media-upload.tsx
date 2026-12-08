"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { MEDIA_BUCKET, MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/lib/media";
import { prepareMediaUpload, saveMedia } from "@/app/admin/media-actions";
import { preparePastUpload, savePastImage } from "@/app/admin/past-actions";

type Labels = { choose: string; uploading: string; failed: string; badType: string; tooBig: string; captionLabel?: string };

let storage: ReturnType<typeof createClient>["storage"] | null = null;
function bucket() {
  storage ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage;
  return storage.from(MEDIA_BUCKET);
}

async function dimensions(file: File): Promise<{ width: number | null; height: number | null }> {
  try {
    const bmp = await createImageBitmap(file);
    const d = { width: bmp.width, height: bmp.height };
    bmp.close();
    return d;
  } catch {
    return { width: null, height: null };
  }
}

/** Uploads straight to storage with a one-time signed URL, then records the image (for an event, or a past event when pastId is set). */
export function MediaUpload({ eventId, pastId, kind, multiple = false, labels, primary = true }: { eventId?: string; pastId?: string; kind: string; multiple?: boolean; labels: Labels; primary?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = Array.from(files);
    let failed: string | null = null;
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      setBusy(list.length > 1 ? `${labels.uploading} ${i + 1}/${list.length}` : labels.uploading);
      if (!MEDIA_TYPES[file.type]) {
        failed = `${file.name}: ${labels.badType}`;
        continue;
      }
      if (file.size > MEDIA_MAX_BYTES) {
        failed = `${file.name}: ${labels.tooBig}`;
        continue;
      }
      try {
        const prep = pastId
          ? await preparePastUpload({ pastId, kind, type: file.type, size: file.size })
          : await prepareMediaUpload({ eventId: eventId ?? "", kind, type: file.type, size: file.size });
        if (!prep.ok) throw new Error(prep.error);
        const up = await bucket().uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type, cacheControl: "31536000" });
        if (up.error) throw new Error(up.error.message);
        const saved = pastId
          ? await savePastImage({ pastId, kind, path: prep.path })
          : await saveMedia({ eventId: eventId ?? "", kind, path: prep.path, ...(await dimensions(file)), caption: list.length === 1 ? caption : null });
        if (!saved.ok) throw new Error(saved.error);
      } catch (e) {
        failed = `${file.name}: ${labels.failed}${e instanceof Error && e.message ? ` (${e.message})` : ""}`;
      }
    }
    setBusy(null);
    setError(failed);
    setCaption("");
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      {labels.captionLabel && (
        <label className="space-y-1">
          <span className="block text-xs text-muted">{labels.captionLabel}</span>
          <input className="input py-1 text-sm" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={120} disabled={!!busy} />
        </label>
      )}
      <label className={`btn btn-sm ${primary ? "btn-primary" : ""} ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
        {busy ?? labels.choose}
        <input
          ref={input}
          type="file"
          accept={Object.keys(MEDIA_TYPES).join(",")}
          multiple={multiple}
          className="sr-only"
          disabled={!!busy}
          onChange={(e) => upload(e.target.files)}
        />
      </label>
      {error && <p className="w-full text-sm text-red-500">{error}</p>}
    </div>
  );
}
