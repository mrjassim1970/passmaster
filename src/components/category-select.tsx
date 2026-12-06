import { db } from "@/lib/supabase";

const STANDARD = ["General", "VIP", "Sponsor", "Host", "Press", "Media", "Government", "Partner", "Staff", "Family"];

/** Guest / sponsor category as a drop-down: the standard list plus anything already used on this event. */
export async function CategorySelect({ eventId, value, name = "category" }: { eventId: string; value?: string | null; name?: string }) {
  const [g, h] = await Promise.all([
    db().from("guests").select("category").eq("event_id", eventId).limit(1000),
    db().from("hosts").select("category").eq("event_id", eventId).limit(1000),
  ]);
  const used = [...((g.data ?? []) as { category: string | null }[]), ...((h.data ?? []) as { category: string | null }[])].map((r) => r.category?.trim()).filter(Boolean) as string[];
  const all = [...new Set([...STANDARD, ...used, ...(value ? [value] : [])])];
  return (
    <select className="input" name={name} defaultValue={value ?? "General"}>
      {all.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}
