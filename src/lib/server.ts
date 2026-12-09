import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { authClient, db, must } from "./supabase";
import { isLang, type Lang } from "./i18n";

export async function getLang(fallback: Lang = "en"): Promise<Lang> {
  const v = (await cookies()).get("pm_lang")?.value;
  return isLang(v) ? v : fallback;
}
export async function hasLangCookie(): Promise<boolean> {
  return isLang((await cookies()).get("pm_lang")?.value);
}

export type Role = "owner" | "org_admin" | "event_manager" | "viewer";
/** Extra powers the Super admin can tick for each Admin. */
export const PERMS = ["website", "venues", "events", "privacy", "team"] as const;
export type Perm = (typeof PERMS)[number];
export type Member = { userId: string; email: string; orgId: string; role: Role; eventIds: string[] | null; perms: string[] };

export async function getMember(): Promise<Member | null> {
  const supa = await authClient();
  const { data } = await supa.auth.getUser();
  if (!data.user) return null;
  const { data: m } = await db()
    .from("memberships")
    .select("org_id, role, event_ids, perms")
    .eq("user_id", data.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!m) return { userId: data.user.id, email: data.user.email ?? "", orgId: "", role: "viewer", eventIds: [], perms: [] };
  return { userId: data.user.id, email: data.user.email ?? "", orgId: m.org_id, role: m.role, eventIds: m.event_ids, perms: m.perms ?? [] };
}

/** Any signed-in member of an organization. */
export async function requireMember(): Promise<Member> {
  const m = await getMember();
  if (!m) redirect("/login");
  if (!m.orgId) redirect("/login?err=notMember");
  return m;
}

/** Super admin: the one person who controls the website and the Admins. */
export const isOwner = (m: Pick<Member, "role">) => m.role === "owner";
/** Super admin or Admin: runs everything day to day. */
export const isAdmin = (m: Pick<Member, "role">) => m.role === "owner" || m.role === "org_admin";
/** Roles this member may give to others, or take away from them. Admins cannot touch other Admins or the Super admin. */
export const assignableRoles = (m: Pick<Member, "role" | "perms">): Role[] =>
  m.role === "owner" ? ["org_admin", "event_manager", "viewer"] : can(m, "team") ? ["event_manager", "viewer"] : [];
/** The Super admin can do everything; an Admin only what the Super admin ticked. */
export const can = (m: Pick<Member, "role" | "perms">, p: Perm) => m.role === "owner" || (m.role === "org_admin" && m.perms.includes(p));

export const canSeeEvent = (m: Member, eventId: string) =>
  isAdmin(m) || m.eventIds === null || m.eventIds.includes(eventId);
export const canEditEvent = (m: Member, eventId: string) => m.role !== "viewer" && canSeeEvent(m, eventId);

export type EventRow = {
  id: string; org_id: string; short_id: number; code: string; name: string; movie_title: string | null; type: string;
  venue: string | null; venue_id: string | null; address: string | null; map_url: string | null; starts_at: string | null; time_zone: string;
  status: "active" | "closed"; notes: string | null; notes_ar: string | null; hosts_can_edit: boolean;
  signing_public_key: string; signing_private_key_enc: string; created_at: string;
};

/** Loads an event the member may access; `edit` requires write permission. Throws/redirects otherwise. */
export async function requireEvent(eventId: string, edit = false): Promise<{ m: Member; ev: EventRow }> {
  const m = await requireMember();
  const ev = must(await db().from("events").select("*").eq("id", eventId).eq("org_id", m.orgId).maybeSingle()) as EventRow | null;
  if (!ev || !canSeeEvent(m, ev.id)) redirect("/admin");
  if (edit && !canEditEvent(m, ev.id)) throw new Error("Not allowed");
  return { m, ev };
}

export async function audit(
  orgId: string,
  actor: string,
  action: string,
  opts: { eventId?: string; entity?: string; entityId?: string; details?: unknown; reason?: string } = {},
) {
  await db().from("audit_log").insert({
    org_id: orgId,
    actor,
    action,
    event_id: opts.eventId ?? null,
    entity: opts.entity ?? null,
    entity_id: opts.entityId ?? null,
    details: opts.details ?? null,
    reason: opts.reason ?? null,
  });
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/** true = allowed */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await db().rpc("pm_rate_limit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) return true; // fail open so the door never stops because of the limiter
  return data === true;
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://passmaster.me").replace(/\/$/, "");
}

/** True when the browser holds a staff sign-in cookie. Only for showing "Dashboard" instead of "Sign in"; access is still checked on every admin page. */
export async function hasStaffSession(): Promise<boolean> {
  return (await cookies()).getAll().some((c) => /^sb-.+-auth-token(.d+)?$/.test(c.name) && c.value.length > 0);
}
