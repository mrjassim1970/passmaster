import type { ReactNode } from "react";
import { seatLabel, zoneSeats, type Layout } from "@/lib/layout";

/**
 * Draws a seat layout: stage at the top, then each zone in its colour, rows centred, aisles as gaps.
 * `seat` renders one seat (a button, a coloured dot …); without it every seat is a plain dot in the zone colour.
 */
export function SeatMap({
  layout,
  seat,
  stageLabel = "Stage",
  size = "md",
  zoneExtra,
}: {
  layout: Layout;
  seat?: (s: { row: string; number: number; label: string; zone: string; color: string }) => ReactNode;
  stageLabel?: string;
  size?: "sm" | "md";
  zoneExtra?: (zone: string) => ReactNode;
}) {
  const dot = size === "sm" ? "h-1.5 w-1.5 rounded-[2px]" : "h-3 w-3 rounded-[3px]";
  const gap = size === "sm" ? "gap-[2px]" : "gap-[3px]";
  return (
    <div className="overflow-x-auto ltr" dir="ltr">
      <div className={`mx-auto min-w-max ${size === "sm" ? "space-y-2" : "space-y-4"}`}>
        <div className={`mx-auto w-1/2 min-w-40 rounded border border-line text-center text-muted ${size === "sm" ? "py-0.5 text-[10px]" : "py-1 text-xs"}`}>
          {stageLabel}
        </div>
        {layout.zones.map((z) => (
          <div key={z.name} className="space-y-1">
            {size === "md" && (
              <div className="flex items-center justify-center gap-2 text-xs text-muted">
                <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: z.color }} />
                <span className="font-medium text-ink">{z.name}</span>
                <span>· {z.kind === "seated" ? `${zoneSeats(z)} seats` : `${z.capacity} standing / unreserved`}</span>
                {zoneExtra?.(z.name)}
              </div>
            )}
            {z.kind === "standing" ? (
              <div
                className={`mx-auto w-3/4 rounded border text-center ${size === "sm" ? "py-1.5 text-[10px]" : "py-4 text-sm"}`}
                style={{ background: z.color + "22", borderColor: z.color }}
              >
                {z.name} · {z.capacity}
              </div>
            ) : (
              z.rows.map((r) => (
                <div key={r.row} className={`flex items-center justify-center ${gap}`}>
                  {size === "md" && <span className="w-12 pe-1 text-right text-[10px] text-muted">{r.row}</span>}
                  {Array.from({ length: r.seats }, (_, i) => {
                    const n = i + 1;
                    const label = seatLabel(r.row, n);
                    return (
                      <span key={n} className={`flex ${gap}`}>
                        {seat ? seat({ row: r.row, number: n, label, zone: z.name, color: z.color }) : <span className={`inline-block ${dot}`} style={{ background: z.color }} />}
                        {r.aisles?.includes(n) && <span className={size === "sm" ? "w-1" : "w-3"} />}
                      </span>
                    );
                  })}
                  {size === "md" && <span className="w-12" />}
                </div>
              ))
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
