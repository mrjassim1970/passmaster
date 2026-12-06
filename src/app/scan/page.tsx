import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDoor } from "@/lib/door";
import { getLang } from "@/lib/server";
import { t, type Key } from "@/lib/i18n";
import Scanner from "./Scanner";
import { leaveGate } from "./join/actions";

export const metadata: Metadata = { title: "Scanner · PassMaster" };

const KEYS = [
  "admitted", "alreadyUsed", "cancelled", "replaced", "invalid", "notTicket", "wrongEvent", "doorsClosed", "firstScan",
  "expected", "manualEntry", "search", "admitManually", "manualReasonPrompt", "torch", "switchCamera", "startCamera",
  "offline", "online", "remaining", "scanNext", "seat", "checkedIn", "valid", "signOut", "freeSeating", "guestOf",
] as const satisfies readonly Key[];

export default async function ScanPage() {
  const door = await getDoor();
  if (!door) redirect("/scan/join");
  const lang = await getLang();
  const text = Object.fromEntries(KEYS.map((k) => [k, t(lang, k)])) as Record<(typeof KEYS)[number], string>;
  return (
    <Scanner
      text={text}
      lang={lang}
      eventName={door.ev.name}
      gateName={door.gateName}
      staffName={door.device.staff_name}
      leave={leaveGate}
    />
  );
}
