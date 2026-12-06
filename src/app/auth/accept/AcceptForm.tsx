"use client";

import { useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

type Text = Record<
  "setPassword" | "newPassword" | "repeatPassword" | "passwordRules" | "passwordsDiffer" | "passwordTooShort" | "save" | "linkInvalid",
  string
>;

export default function AcceptForm({ text, url, anonKey }: { text: Text; url: string; anonKey: string }) {
  const supabase = useMemo(() => createBrowserClient(url, anonKey), [url, anonKey]);
  const [state, setState] = useState<"loading" | "ready" | "bad">("loading");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      try {
        if (hash.get("access_token") && hash.get("refresh_token")) {
          const { error } = await supabase.auth.setSession({
            access_token: hash.get("access_token")!,
            refresh_token: hash.get("refresh_token")!,
          });
          if (error) throw error;
        } else if (query.get("code")) {
          const { error } = await supabase.auth.exchangeCodeForSession(query.get("code")!);
          if (error) throw error;
        } else if (query.get("token_hash") && query.get("type")) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: query.get("token_hash")!,
            type: query.get("type") as "invite" | "recovery",
          });
          if (error) throw error;
        }
        const { data } = await supabase.auth.getUser();
        history.replaceState(null, "", window.location.pathname);
        setState(data.user ? "ready" : "bad");
      } catch {
        setState("bad");
      }
    })();
  }, [supabase]);

  if (state === "loading") return <div className="card">…</div>;
  if (state === "bad") return <div className="card text-red-700">{text.linkInvalid}</div>;

  return (
    <form
      className="card space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const p1 = String(f.get("p1"));
        const p2 = String(f.get("p2"));
        if (p1.length < 10 || p1.length > 128) return setErr(text.passwordTooShort);
        if (p1 !== p2) return setErr(text.passwordsDiffer);
        setBusy(true);
        const { error } = await supabase.auth.updateUser({ password: p1 });
        setBusy(false);
        if (error) return setErr(error.message);
        window.location.href = "/admin";
      }}
    >
      <h2 className="font-semibold">{text.setPassword}</h2>
      <label className="block">
        <span className="label">{text.newPassword}</span>
        <input className="input ltr" name="p1" type="password" autoComplete="new-password" required />
        <span className="block text-xs text-muted mt-1">{text.passwordRules}</span>
      </label>
      <label className="block">
        <span className="label">{text.repeatPassword}</span>
        <input className="input ltr" name="p2" type="password" autoComplete="new-password" required />
      </label>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className="btn btn-primary w-full" disabled={busy} type="submit">
        {text.save}
      </button>
    </form>
  );
}
