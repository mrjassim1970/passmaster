"use server";

import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase";
import { clientIp, rateLimit, siteUrl } from "@/lib/server";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const ip = await clientIp();
  if (!(await rateLimit(`login:${ip}:${email}`, 5, 60))) redirect("/login?err=k:tooMany");
  const supa = await authClient();
  const { error } = await supa.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?err=k:badLogin");
  redirect("/admin");
}

export async function forgotPassword(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (email && (await rateLimit(`forgot:${email}`, 3, 3600))) {
    const supa = await authClient();
    await supa.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/auth/accept` });
  }
  redirect("/login?msg=k:resetSent");
}

export async function signOut() {
  const supa = await authClient();
  await supa.auth.signOut();
  redirect("/login");
}
