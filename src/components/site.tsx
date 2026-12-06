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
