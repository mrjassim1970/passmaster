"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function NavLinks({ items, className = "" }: { items: [string, string][]; className?: string }) {
  const path = usePathname();
  return (
    <>
      {items.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className={`nav-link ${className}`}
          aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </>
  );
}

/** Counts down to `iso`. Renders nothing until mounted, so server and client markup match. */
export function Countdown({ iso, labels }: { iso: string; labels: { d: string; h: string; m: string; s: string } }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  if (now === null) return <div className="h-[74px]" />;
  const left = Math.max(0, new Date(iso).getTime() - now);
  if (left === 0) return null;
  const parts: [number, string][] = [
    [Math.floor(left / 86400000), labels.d],
    [Math.floor(left / 3600000) % 24, labels.h],
    [Math.floor(left / 60000) % 60, labels.m],
    [Math.floor(left / 1000) % 60, labels.s],
  ];
  return (
    <div className="flex gap-3" dir="ltr">
      {parts.map(([v, l]) => (
        <div key={l} className="min-w-[64px] rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-center">
          <div className="text-2xl font-bold tabular-nums">{String(v).padStart(2, "0")}</div>
          <div className="text-[11px] text-white/60">{l}</div>
        </div>
      ))}
    </div>
  );
}
