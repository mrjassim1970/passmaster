import { redirect } from "next/navigation";
import { db, must } from "@/lib/supabase";
import { assignableRoles, getLang, isAdmin, requireMember } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import { ConfirmButton } from "@/components/client";
import { Field, Flash } from "@/components/server";
import { changeRole, inviteMember, removeMember } from "../actions";

export default async function TeamPage({ searchParams }: PageProps<"/admin/team">) {
  const m = await requireMember();
  if (!isAdmin(m)) redirect("/admin");
  const roles = assignableRoles(m) as string[];
  const manageable = (uid: string, role: string) => uid !== m.userId && roles.includes(role);
  const lang = await getLang();
  const sp = await searchParams;
  const members = must(await db().from("memberships").select("user_id, role").eq("org_id", m.orgId)) as { user_id: string; role: Key }[];
  const users = await Promise.all(members.map((x) => db().auth.admin.getUserById(x.user_id)));
  return (
    <div className="space-y-4 max-w-2xl">
      <Flash lang={lang} msg={sp.msg as string} err={sp.err as string} />
      <h1 className="text-2xl font-bold">{t(lang, "members")}</h1>
      <div className="card p-0 overflow-x-auto">
        <table className="list">
          <tbody>
            {members.map((x, i) => {
              const u = users[i].data.user;
              return (
                <tr key={x.user_id}>
                  <td className="ltr">{u?.email}</td>
                  <td>
                    {!manageable(x.user_id, x.role) ? (
                      t(lang, x.role)
                    ) : (
                      <form action={changeRole} className="flex items-center gap-1">
                        <input type="hidden" name="user_id" value={x.user_id} />
                        <select className="input py-1 text-sm" name="role" defaultValue={x.role}>
                          {roles.map((r) => (
                            <option key={r} value={r}>
                              {t(lang, r as Key)}
                            </option>
                          ))}
                        </select>
                        <button className="btn btn-sm">{t(lang, "save")}</button>
                      </form>
                    )}
                  </td>
                  <td className="text-xs text-muted">{u?.last_sign_in_at ? "✓" : "…"}</td>
                  <td>
                    {manageable(x.user_id, x.role) && (
                      <form action={removeMember}>
                        <input type="hidden" name="user_id" value={x.user_id} />
                        <ConfirmButton className="btn btn-sm btn-danger" label={t(lang, "remove")} question={`${t(lang, "remove")} ${u?.email}?`} />
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <form action={inviteMember} className="card grid sm:grid-cols-3 gap-2 items-end">
        <h2 className="font-semibold sm:col-span-3">{t(lang, "inviteMember")}</h2>
        <Field label={t(lang, "email")}>
          <input className="input ltr" name="email" type="email" required />
        </Field>
        <Field label={t(lang, "role")}>
          <select className="input" name="role" defaultValue="event_manager">
            {roles.map((r) => (
              <option key={r} value={r}>
                {t(lang, r as Key)}
              </option>
            ))}
          </select>
        </Field>
        <button className="btn btn-primary" type="submit">
          {t(lang, "invite")}
        </button>
      </form>
    </div>
  );
}
