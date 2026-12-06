import type { Lang } from "@/lib/i18n";

/** PassMaster mark: a gold admit-one ticket with a play button in its window. Flat, so it stays sharp at any size. */
export function Mark({ size = 40, className = "", title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id="pm-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbe08a" />
          <stop offset="0.45" stopColor="#e9b440" />
          <stop offset="1" stopColor="#b47b14" />
        </linearGradient>
        <mask id="pm-notch">
          <rect width="64" height="64" fill="#fff" />
          <circle cx="2" cy="32" r="6.5" fill="#000" />
          <circle cx="62" cy="32" r="6.5" fill="#000" />
        </mask>
      </defs>
      <rect x="2" y="12" width="60" height="40" rx="5" fill="url(#pm-gold)" mask="url(#pm-notch)" />
      <path d="M14.5 16.5v31" stroke="#0b0b0f" strokeWidth="1.6" strokeDasharray="2.4 2.6" strokeLinecap="round" />
      <rect x="20" y="19" width="35" height="26" rx="4" fill="#0b0b0f" />
      <path d="M33 25.2 44 32l-11 6.8z" fill="url(#pm-gold)" stroke="url(#pm-gold)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + wordmark. tone="light" for dark backgrounds, "dark" for light backgrounds. */
export function Logo({
  lang = "en",
  tone = "light",
  size = 34,
  className = "",
}: {
  lang?: Lang;
  tone?: "light" | "dark";
  size?: number;
  className?: string;
}) {
  const first = lang === "ar" ? "باس" : "Pass";
  const second = lang === "ar" ? "ماستر" : "Master";
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`} style={{ fontSize: size * 0.62 }}>
      <Mark size={size} />
      <span className="leading-none">
        <span className={tone === "light" ? "text-white" : "text-[#0b0b0f]"}>{first}</span>
        {lang === "ar" && " "}
        <span className="text-gold">{second}</span>
      </span>
    </span>
  );
}
