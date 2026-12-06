import "server-only";

// Outgoing email through Resend (https://resend.com, free plan: 3,000 emails a month, 100 a day).
// Set RESEND_API_KEY in Vercel. Without it emails are skipped and everything else still works.
// EMAIL_FROM can override the sender, e.g. "PassMaster <noreply@passmaster.me>".

export type EmailResult = "sent" | "failed" | "skipped";

export const emailEnabled = () => !!process.env.RESEND_API_KEY;

export async function sendEmail(msg: { to: string; subject: string; html: string; text: string; replyTo?: string }): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return "skipped";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "PassMaster <noreply@passmaster.me>",
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.replyTo || process.env.EMAIL_REPLY_TO ? { reply_to: msg.replyTo || process.env.EMAIL_REPLY_TO } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("email failed", res.status, (await res.text()).slice(0, 300));
      return "failed";
    }
    return "sent";
  } catch (e) {
    console.error("email failed", e);
    return "failed";
  }
}

export const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
