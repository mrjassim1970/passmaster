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

type Img = { src: string; w: number; h: number; light?: boolean };
type Assets = { poster: string | null; logo: Img | null; venue: Img | null; sponsors: { src: string; w: number; h: number }[] };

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
const imgCache = new Map<string, Promise<Img | null>>();

/** True when a logo is mostly light/white (made for dark backgrounds), judged on its visible pixels. */
async function isLight(png: Buffer): Promise<boolean> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] < 128) continue;
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    n++;
  }
  return n > 0 && sum / n > 190;
}

function loadImage(path: string, mode: "cover" | "logo"): Promise<Img | null> {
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
          return { src: `data:image/${mode === "cover" ? "jpeg" : "png"};base64,${data.toString("base64")}`, w: info.width, h: info.height, light: mode === "logo" ? await isLight(data) : false };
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
  const [poster, logo, venue, ...sponsors] = await Promise.all([
    media.poster ? loadImage(media.poster.path, "cover") : media.banner ? loadImage(media.banner.path, "cover") : null,
    media.logo ? loadImage(media.logo.path, "logo") : null,
    media.venue ? loadImage(media.venue.path, "logo") : null,
    ...media.sponsors.slice(0, 8).map((s) => loadImage(s.path, "logo")),
  ]);
  return { poster: poster?.src ?? null, logo, venue, sponsors: sponsors.filter((s): s is NonNullable<typeof s> => !!s) };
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

/*
 * The fixed ticket template (1080×1920 PNG). Every ticket uses the same spots:
 *   0–860      poster (from the Images tab), with ADMIT ONE and the ticket number on top
 *   700–990    film logo or title, date · time, host cinema logo (or venue name)
 *   1020–1460  QR code
 *   1480–1690  seat (or ticket number for open seating) right under the QR, hall, reference
 *   1710–1920  sponsor logos (from the Images tab)
 */
export async function ticketImage(ev: EventRow, t: TicketForImage, assets: Assets, opts: { sample?: boolean } = {}): Promise<ImageResponse> {
  const qr = await QRCode.toDataURL(qrString(ev, t), { errorCorrectionLevel: "Q", margin: 2, width: 400, color: { dark: "#000000", light: "#ffffff" } });
  const { date, time } = when(t.screenings?.starts_at ?? ev.starts_at, ev.time_zone);
  const seated = t.screenings?.seating_mode !== "free" && t.seats;
  const title = ev.movie_title || ev.name;
  const hall = t.screenings?.name?.toUpperCase() || "HALL";
  const stamp = opts.sample ? "SAMPLE" : t.status === "cancelled" ? "VOID" : null;
  const number = t.serial != null ? pad3(t.serial) : null;

  const big = seated ? `SEAT ${t.seats!.label}` : number ? `Nº ${number}` : "OPEN SEATING";
  const small = seated ? `${hall}  ·  ROW ${t.seats!.row}${number ? `  ·  Nº ${number}` : ""}` : `${hall}  ·  OPEN SEATING`;

  return new ImageResponse(
    (
      <div style={{ width: TICKET_W, height: TICKET_H, display: "flex", flexDirection: "column", background: "#0b0b0f", color: "#fff", fontFamily: "Inter", position: "relative" }}>
        {/* 1. Poster */}
        <div style={{ width: TICKET_W, height: POSTER_H, display: "flex", position: "relative", background: `linear-gradient(160deg, #fbe08a, ${GOLD} 45%, #6b4a0c)` }}>
          {assets.poster ? (
            <img src={assets.poster} width={TICKET_W} height={POSTER_H} style={{ objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width: TICKET_W, height: POSTER_H, alignItems: "center", justifyContent: "center", padding: 80, fontSize: 40, fontWeight: 600, color: "rgba(11,11,15,0.55)", letterSpacing: 4 }}>
              POSTER
            </div>
          )}
          <div style={{ position: "absolute", left: 0, top: POSTER_H - 320, width: TICKET_W, height: 320, display: "flex", background: "linear-gradient(to bottom, rgba(11,11,15,0), #0b0b0f)" }} />
          <div style={{ position: "absolute", top: 40, left: 48, display: "flex", padding: "10px 22px", borderRadius: 999, background: "rgba(11,11,15,0.75)", border: `2px solid ${GOLD}`, color: GOLD, fontSize: 26, fontWeight: 800, letterSpacing: 4 }}>
            ADMIT ONE
          </div>
          {number ? (
            <div style={{ position: "absolute", top: 40, right: 48, display: "flex", padding: "10px 22px", borderRadius: 999, background: "rgba(11,11,15,0.75)", color: "#fff", fontSize: 30, fontWeight: 800, letterSpacing: 2 }}>
              {`Nº ${number}`}
            </div>
          ) : null}
        </div>

        {/* 2. Film, date and time, venue */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", width: TICKET_W, height: 290, marginTop: -160, paddingLeft: 60, paddingRight: 60 }}>
          {assets.logo ? (
            <img src={assets.logo.src} width={fit(assets.logo, 760, 120).w} height={fit(assets.logo, 760, 120).h} />
          ) : (
            <div style={{ display: "flex", fontSize: 56, fontWeight: 800, lineHeight: 1.05, textAlign: "center" }}>{title}</div>
          )}
          <div style={{ display: "flex", marginTop: 16, fontSize: 40, fontWeight: 800, color: GOLD, letterSpacing: 2 }}>{`${date}${time ? `  ·  ${time}` : ""}`}</div>
          {assets.venue ? (
            <div style={{ display: "flex", flexDirection: "row", alignItems: "center", marginTop: 14 }}>
              <div style={{ display: "flex", alignItems: "center", padding: "8px 18px", background: assets.venue.light ? "#16161c" : "#ffffff", border: `2px solid ${assets.venue.light ? GOLD : "#ffffff"}`, borderRadius: 14 }}>
                <img src={assets.venue.src} width={fit(assets.venue, 260, 60).w} height={fit(assets.venue, 260, 60).h} />
              </div>
              {ev.venue ? <div style={{ display: "flex", marginLeft: 18, fontSize: 28, color: "rgba(255,255,255,0.8)" }}>{ev.venue}</div> : null}
            </div>
          ) : ev.venue ? (
            <div style={{ display: "flex", marginTop: 6, fontSize: 28, color: "rgba(255,255,255,0.75)" }}>{ev.venue}</div>
          ) : null}
        </div>

        {/* 3. QR code */}
        <div style={{ display: "flex", justifyContent: "center", width: TICKET_W, marginTop: 30 }}>
          <div style={{ display: "flex", width: 440, height: 440, padding: 20, background: "#fff", borderRadius: 28, position: "relative" }}>
            <img src={qr} width={400} height={400} />
            {stamp ? (
              <div style={{ position: "absolute", top: 0, left: 0, width: 440, height: 440, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.8)", color: "#b91c1c", fontSize: 64, fontWeight: 800, letterSpacing: 6, borderRadius: 28 }}>
                {stamp}
              </div>
            ) : null}
          </div>
        </div>

        {/* 4. Seat (or number) right under the QR */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: TICKET_W, height: 210, marginTop: 20 }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, color: GOLD, letterSpacing: 2, lineHeight: 1 }}>{big}</div>
          <div style={{ display: "flex", marginTop: 14, fontSize: 30, fontWeight: 600, letterSpacing: 3, color: "#fff" }}>{small}</div>
          <div style={{ display: "flex", marginTop: 12, fontSize: 22, letterSpacing: 3, color: "rgba(255,255,255,0.5)" }}>{`${t.reference}  ·  INVITATION ONLY  ·  NOT FOR SALE`}</div>
        </div>

        {/* 5. Sponsor logos */}
        <div style={{ position: "absolute", left: 0, top: TICKET_H - 210, width: TICKET_W, height: 210, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#ffffff", color: "#16161a" }}>
          {!assets.sponsors.length && opts.sample && (
            <div style={{ display: "flex", width: 1000, fontSize: 20, letterSpacing: 4, fontWeight: 600, color: "#6b7280", justifyContent: "center" }}>SPONSOR LOGOS</div>
          )}
          {assets.sponsors.length ? (
            // logos side by side, no label; up to 5 in one row, more go into two rows
            (() => {
              const n = assets.sponsors.length;
              const rows = n > 5 ? 2 : 1;
              const perRow = Math.ceil(n / rows);
              const maxH = rows === 1 ? 130 : 72;
              return Array.from({ length: rows }, (_, r) => (
                <div key={r} style={{ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center", width: 1040, height: maxH + 10 }}>
                  {assets.sponsors.slice(r * perRow, (r + 1) * perRow).map((s, i) => {
                    const box = fit(s, Math.floor(1040 / perRow) - 40, maxH);
                    return <img key={i} src={s.src} width={box.w} height={box.h} style={{ marginLeft: 20, marginRight: 20 }} />;
                  })}
                </div>
              ));
            })()
          ) : (
            <div style={{ display: "flex", flexDirection: "row", fontSize: 34, fontWeight: 800, marginTop: 10 }}>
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
  `${ev.code}-${t.serial != null ? pad3(t.serial) : t.reference}${t.seats ? `-${t.seats.label}` : ""}.jpg`;

/** The ticket as a compressed JPEG (a few hundred KB instead of a 2 MB PNG); the QR stays sharp enough to scan. */
export async function ticketJpeg(ev: EventRow, t: TicketForImage, assets: Assets, opts: { sample?: boolean } = {}): Promise<Buffer> {
  const png = Buffer.from(await (await ticketImage(ev, t, assets, opts)).arrayBuffer());
  return sharp(png).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
}
