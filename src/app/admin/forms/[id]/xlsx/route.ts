import { redirect } from "next/navigation";
import { db, must } from "@/lib/supabase";
import { audit, getLang, requireMember } from "@/lib/server";
import { t } from "@/lib/i18n";
import { fmt } from "@/lib/time";
import { all } from "@/lib/report";
import { xlsx, type Cell } from "@/lib/xlsx";
import { maskCivilId, REG_FORM_COLS, type RegForm, type Registration } from "@/lib/registration";

// Excel list of everyone who registered on a form. Full Civil IDs only for org admins.
export async function GET(_req: Request, ctx: RouteContext<"/admin/forms/[id]/xlsx">) {
  const { id } = await ctx.params;
  const m = await requireMember();
  const lang = await getLang();
  const f = must(await db().from("registration_forms").select(REG_FORM_COLS).eq("id", id).eq("org_id", m.orgId).maybeSingle()) as RegForm | null;
  if (!f) redirect("/admin/forms");
  const rows = await all<Registration>((a, b) =>
    db().from("registrations").select("id, number, name, phone, email, civil_id, language, status, email_status, created_at").eq("form_id", f.id).order("number").range(a, b),
  );
  const full = m.role === "org_admin";
  const L = (k: Parameters<typeof t>[1]) => t(lang, k);
  const head: Cell[] = [L("regNo"), L("name"), L("phone"), L("email"), ...(f.civil_id !== "off" ? [L("civilIdCol")] : []), L("language"), L("dateTime"), L("status"), L("emailCol")];
  const body = rows.map(
    (r) =>
      [
        r.number,
        r.name,
        r.phone,
        r.email,
        ...(f.civil_id !== "off" ? [full ? r.civil_id : maskCivilId(r.civil_id)] : []),
        r.language,
        fmt(r.created_at, f.time_zone, "en"),
        r.status,
        r.email_status,
      ] as Cell[],
  );
  const file = xlsx([{ name: L("registeredCount"), rows: [head, ...body], widths: [8, 28, 16, 30, ...(f.civil_id !== "off" ? [16] : []), 8, 26, 12, 10] }]);
  await audit(m.orgId, m.email, "export.registrations", { entity: "registration_form", entityId: f.id, details: { rows: rows.length } });
  return new Response(Buffer.from(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${f.slug}-registrations.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
