import "server-only";
import { zipSync } from "fflate";
import { loadTicketAssets, ticketFileName, ticketImage, type TicketForImage } from "./ticket-image";
import type { EventRow } from "./server";

const safeName = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 80);

/** One ticket as a PNG response. `download` makes the browser save it instead of showing it. */
export async function ticketPngResponse(ev: EventRow, t: TicketForImage, download: boolean): Promise<Response> {
  const img = await ticketImage(ev, t, await loadTicketAssets(ev.id));
  const body = await img.arrayBuffer();
  return new Response(body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName(ticketFileName(ev, t))}"`,
    },
  });
}

/** Many tickets as one ZIP of PNGs (stored, not recompressed: PNGs are already compressed). */
export async function ticketsZipResponse(ev: EventRow, tickets: TicketForImage[], name: string): Promise<Response> {
  const assets = await loadTicketAssets(ev.id);
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  // a few at a time keeps memory and CPU steady on the server
  for (let i = 0; i < tickets.length; i += 4) {
    const part = await Promise.all(
      tickets.slice(i, i + 4).map(async (t) => [ticketFileName(ev, t), new Uint8Array(await (await ticketImage(ev, t, assets)).arrayBuffer())] as const),
    );
    for (const [n, bytes] of part) files[safeName(n)] = [bytes, { level: 0 }];
  }
  const zip = zipSync(files);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${safeName(name)}.zip"`,
    },
  });
}

export const bySerial = (a: TicketForImage, b: TicketForImage) => (a.serial ?? 1e9) - (b.serial ?? 1e9) || a.reference.localeCompare(b.reference);
