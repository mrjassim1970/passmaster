/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text -- rendered to PNG by Satori, not the DOM */
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import QRCode from "qrcode";
import sharp from "sharp";
import { db } from "./supabase";
import { groupMedia, mediaUrl, type MediaItem } from "./media";
import { qrString } from "./tickets";
import type { EventRow } from "./server";

export const TICKET_W = 1080;
export const TICKET_H = 1920;
const POSTER_H = 860;
const GOLD = "#e9b440";

export type TicketForImage = {
  id: string;
  token_version: number;
  reference: string;
  serial: number | null;
  status: string;
  seats: { row: string; number: number; label: string } | null;
  screenings: { name: string; starts_at: string | null; seating_mode: string } | null;
};

/** Select string that loads everything a ticket image needs. */
export const TICKET_IMAGE_COLS = "id, token_version, reference, serial, status, seats(row, number, label), screenings(name, starts_at, seating_mode)";

type Assets = { poster: string | null; logo: { src: string; w: number; h: number } | null; sponsors: { src: string; w: number; h: number }[] };

// ---- fonts (read once) ----
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 800; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    ([400, 600, 800] as const).map(async (weight) => ({
      name: "Inter",
      data: await readFile(join(process.cwd(), "assets", "fonts", `Inter-${weight}.woff`)),
      weight,
      style: "normal" as const,
    })),
  );
  return fonts;
}

// ---- images: fetched once per object (paths are immutable) and converted to PNG/JPEG data URIs ----
const imgCache = new Map<string, Promise<{ src: string; w: number; h: number } | null>>();
function loadImage(path: string, mode: "cover" | "logo"): Promise<{ src: string; w: number; h: number } | null> {
  const key = `${mode}:${path}`;
  if (!imgCache.has(key)) {
    imgCache.set(
      key,
      (async () => {
        try {
          const res = await fetch(mediaUrl(path));
          if (!res.ok) return null;
          const input = Buffer.from(await res.arrayBuffer());
          const img =
            mode === "cover"
              ? sharp(input).rotate().resize(TICKET_W, POSTER_H, { fit: "cover", position: "top" }).jpeg({ quality: 86 })
              : sharp(input).rotate().resize({ height: 240, width: 720, fit: "inside", withoutEnlargement: true }).png();
          const { data, info } = await img.toBuffer({ resolveWithObject: true });
          return { src: `data:image/${mode === "cover" ? "jpeg" : "png"};base64,${data.toString("base64")}`, w: info.width, h: info.height };
        } catch {
          return null;
        }
      })(),
    );
  }
  return imgCache.get(key)!;
}

export async function loadTicketAssets(eventId: string): Promise<Assets> {
  const { data } = await db().from("event_media").select("id,kind,path,width,height,caption,sort").eq("event_id", eventId);
  const media = groupMedia((data ?? []) as MediaItem[]);
  const [poster, logo, ...sponsors] = await Promise.all([
    media.poster ? loadImage(media.poster.path, "cover") : media.banner ? loadImage(media.banner.path, "cover") : null,
    media.logo ? loadImage(media.logo.path, "logo") : null,
    ...media.sponsors.slice(0, 8).map((s) => loadImage(s.path, "logo")),
  ]);
  return { poster: poster?.src ?? null, logo, sponsors: sponsors.filter((s): s is NonNullable<typeof s> => !!s) };
}

const pad3 = (n: number) => String(n).padStart(3, "0");
/** Scale an image box to fit inside maxW × maxH, keeping its shape. */
const fit = (img: { w: number; h: number }, maxW: number, maxH: number) => {
  const k = Math.min(maxW / img.w, maxH / img.h, 1.5);
  return { w: Math.round(img.w * k), h: Math.round(img.h * k) };
};
function when(iso: string | null, tz: string) {
  if (!iso) return { date: "DATE TBC", time: "" };
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return { date: date.replace(/,/g, "").toUpperCase(), time };
}

/** Renders one portrait ticket (1080×1920 PNG): poster, film logo, seat, QR, serial and sponsor logos. */
export async function ticketImage(ev: EventRow, t: TicketForImage, assets: Assets): Promise<ImageResponse> {
  const qr = await QRCode.toDataURL(qrString(ev, t), { errorCorrectionLevel: "Q", margin: 2, width: 420, color: { dark: "#000000", light: "#ffffff" } });
  const { date, time } = when(t.screenings?.starts_at ?? ev.starts_at, ev.time_zone);
  const seated = t.screenings?.seating_mode !== "free" && t.seats;
  const title = ev.movie_title || ev.name;
  const void_ = t.status === "cancelled";

  const label = (s: string) => <div style={{ display: "flex", fontSize: 24, letterSpacing: 4, color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>{s}</div>;
  const cell = (head: string, value: string, width: number, gold: boolean) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width, height: 186 }}>
      {label(head)}
      <div style={{ display: "flex", fontSize: gold ? 76 : 56, fontWeight: 800, marginTop: 4, color: gold ? GOLD : "#fff" }}>{value}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: TICKET_W, height: TICKET_H, display: "flex", flexDirection: "column", background: "#0b0b0f", color: "#fff", fontFamily: "Inter", position: "relative" }}>
        {/* Poster */}
        <div style={{ width: TICKET_W, height: POSTER_H, display: "flex", position: "relative", background: `linear-gradient(160deg, #fbe08a, ${GOLD} 45%, #6b4a0c)` }}>
          {assets.poster ? (
            <img src={assets.poster} width={TICKET_W} height={POSTER_H} style={{ objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", padding: 80, fontSize: 96, fontWeight: 800, color: "#0b0b0f", textAlign: "center" }}>
              {title}
            </div>
          )}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 360, display: "flex", background: "linear-gradient(to bottom, rgba(11,11,15,0), #0b0b0f)" }} />
          <div style={{ position: "absolute", top: 40, left: 48, display: "flex", padding: "10px 22px", borderRadius: 999, background: "rgba(11,11,15,0.75)", border: `2px solid ${GOLD}`, color: GOLD, fontSize: 26, fontWeight: 800, letterSpacing: 4 }}>
            ADMIT ONE
          </div>
          {t.serial != null && (
            <div style={{ position: "absolute", top: 40, right: 48, display: "flex", padding: "10px 22px", borderRadius: 999, background: "rgba(11,11,15,0.75)", color: "#fff", fontSize: 30, fontWeight: 800, letterSpacing: 2 }}>
              {`Nº ${pad3(t.serial)}`}
            </div>
          )}
        </div>


        {/* Title + when/where */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: TICKET_W, height: 300, marginTop: -120, paddingLeft: 60, paddingRight: 60 }}>
          {assets.logo ? (
            <img src={assets.logo.src} width={fit(assets.logo, 720, 180).w} height={fit(assets.logo, 720, 180).h} />
          ) : (
            <div style={{ display: "flex", fontSize: 64, fontWeight: 800, lineHeight: 1.05, textAlign: "center" }}>{title}</div>
          )}
          <div style={{ display: "flex", marginTop: 22, fontSize: 34, fontWeight: 600, color: GOLD, letterSpacing: 2 }}>{`${date}${time ? `  ·  ${time}` : ""}`}</div>
          {ev.venue ? <div style={{ display: "flex", marginTop: 8, fontSize: 30, color: "rgba(255,255,255,0.75)" }}>{ev.venue}</div> : null}
        </div>

        {/* Hall / Row / Seat */}
        <div style={{ display: "flex", flexDirection: "row", width: 960, height: 190, marginTop: 30, marginLeft: 60, borderRadius: 28, border: "2px solid rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.05)" }}>
          {seated ? cell("HALL", (t.screenings?.name ?? "").replace(/^hall\s*/i, "") || "—", 300, false) : cell(t.screenings?.name?.toUpperCase() ?? "HALL", "Free seating", 956, true)}
          {seated ? <div style={{ width: 2, height: 186, display: "flex", background: "rgba(255,255,255,0.14)" }} /> : null}
          {seated ? cell("ROW", t.seats!.row, 300, false) : null}
          {seated ? <div style={{ width: 2, height: 186, display: "flex", background: "rgba(255,255,255,0.14)" }} /> : null}
          {seated ? cell("SEAT", t.seats!.label, 352, true) : null}
        </div>

        {/* QR + reference */}
        <div style={{ display: "flex", flexDirection: "row", alignItems: "center", width: 960, height: 370, marginTop: 36, marginLeft: 60 }}>
          <div style={{ display: "flex", width: 358, height: 358, padding: 14, background: "#fff", borderRadius: 24, position: "relative" }}>
            <img src={qr} width={330} height={330} />
            {void_ ? (
              <div style={{ position: "absolute", top: 0, left: 0, width: 358, height: 358, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.85)", color: "#b91c1c", fontSize: 56, fontWeight: 800, borderRadius: 24 }}>
                VOID
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", width: 562, marginLeft: 40 }}>
            {label("TICKET")}
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, marginTop: 6, letterSpacing: 1 }}>{t.reference}</div>
            <div style={{ display: "flex", marginTop: 26, fontSize: 26, lineHeight: 1.35, color: "rgba(255,255,255,0.7)" }}>
              Show this QR code at the door. Each ticket admits one person once.
            </div>
            <div style={{ display: "flex", marginTop: 18, fontSize: 24, fontWeight: 800, letterSpacing: 3, color: GOLD }}>INVITATION ONLY · NOT FOR SALE</div>
          </div>
        </div>

        {/* Sponsors */}
        <div style={{ position: "absolute", left: 0, top: TICKET_H - 210, width: TICKET_W, height: 210, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#ffffff", color: "#16161a" }}>
          {assets.sponsors.length ? (
            <div style={{ display: "flex", width: 1000, fontSize: 20, letterSpacing: 4, fontWeight: 600, color: "#6b7280", justifyContent: "center" }}>IN PARTNERSHIP WITH</div>
          ) : null}
          {assets.sponsors.length ? (
            <div style={{ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center", width: 1000, height: 100, marginTop: 18 }}>
              {assets.sponsors.map((s, i) => {
                const box = fit(s, Math.floor(1000 / assets.sponsors.length) - 48, 90);
                return <img key={i} src={s.src} width={box.w} height={box.h} style={{ marginLeft: 24, marginRight: 24 }} />;
              })}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "row", fontSize: 34, fontWeight: 800 }}>
              <span>Pass</span>
              <span style={{ color: "#c8921c" }}>Master</span>
            </div>
          )}
        </div>
      </div>
    ),
    {
      width: TICKET_W,
      height: TICKET_H,
      fonts: await loadFonts(),
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

export const ticketFileName = (ev: EventRow, t: TicketForImage) =>
  `${ev.code}-${t.serial != null ? pad3(t.serial) : t.reference}${t.seats ? `-${t.seats.label}` : ""}.png`;
