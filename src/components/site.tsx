import Image from "next/image";
import { mediaUrl, type MediaItem } from "@/lib/media";

/** Page heading band used by the inner public pages. */
export function PageHero({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string }) {
  return (
    <section className="spotlights border-b border-white/10">
      <div className="mx-auto max-w-6xl space-y-3 px-5 py-16 md:py-20">
        {eyebrow && <div className="site-eyebrow">{eyebrow}</div>}
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
        {sub && <p className="max-w-2xl text-lg text-white/65">{sub}</p>}
      </div>
    </section>
  );
}

/** The host cinema's logo on a light panel (logos are usually made for light backgrounds), with a small "Hosted at" label. */
export function VenueBadge({ item, label, name, size = "md" }: { item: MediaItem; label: string; name?: string | null; size?: "md" | "lg" }) {
  const h = size === "lg" ? 64 : 48;
  const w = item.width && item.height ? Math.round((item.width / item.height) * h) : h * 3;
  return (
    <div className="inline-flex items-center gap-4 rounded-2xl border border-gold/40 bg-[#16161c]/90 px-4 py-2.5 shadow-[0_10px_30px_-10px_rgb(233_180_64/0.45)]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold rtl:tracking-normal">{label}</span>
      <Image src={mediaUrl(item.path)} alt="" width={Math.min(w, 260)} height={h} className="h-auto max-h-16 w-auto object-contain" style={{ height: h }} />
      {name && <span className={`font-semibold text-white ${size === "lg" ? "text-lg" : "text-base"}`}>{name.split(",")[0]}</span>}
    </div>
  );
}
