"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Text = Record<
  | "admitted" | "alreadyUsed" | "cancelled" | "replaced" | "invalid" | "notTicket" | "wrongEvent" | "doorsClosed" | "firstScan"
  | "expected" | "manualEntry" | "search" | "admitManually" | "manualReasonPrompt" | "torch" | "switchCamera" | "startCamera"
  | "offline" | "online" | "remaining" | "scanNext" | "seat" | "checkedIn" | "valid" | "signOut" | "freeSeating" | "guestOf",
  string
>;

type ScanResult = {
  result: string;
  guest_name?: string;
  plus_one_name?: string | null;
  idx?: number;
  seat_label?: string | null;
  category?: string;
  reference?: string;
  first_time?: string;
  first_gate?: string;
  event_name?: string;
  message?: string;
};
type SearchRow = { ticket_id: string; name: string; category: string; seat: string | null; reference: string; status: string };
type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

const COLORS: Record<string, string> = {
  admitted: "bg-green-600",
  wrong_event: "bg-orange-500",
  doors_closed: "bg-orange-500",
};

export default function Scanner(props: {
  text: Text;
  lang: "en" | "ar";
  eventName: string;
  gateName: string;
  staffName: string;
  leave: () => Promise<void>;
}) {
  const { text } = props;
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  const busyRef = useRef(false);
  const lastRef = useRef<{ v: string; at: number }>({ v: "", at: 0 });
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState("");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [torch, setTorch] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [stats, setStats] = useState<{ expected: number; admitted: number } | null>(null);
  const [online, setOnline] = useState(true);
  const [panel, setPanel] = useState<"" | "ref" | "search">("");
  const [rows, setRows] = useState<SearchRow[]>([]);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const label = (r: string) =>
    ({
      admitted: text.admitted,
      already_used: text.alreadyUsed,
      cancelled: text.cancelled,
      replaced: text.replaced,
      invalid: text.invalid,
      not_ticket: text.notTicket,
      wrong_event: text.wrongEvent,
      doors_closed: text.doorsClosed,
    })[r] ?? r;

  const loadStats = useCallback(async () => {
    try {
      const r = await fetch("/api/door/search", { cache: "no-store" });
      if (r.status === 401) return window.location.assign("/scan/join");
      setStats(await r.json());
    } catch {}
  }, []);

  const dismiss = useCallback(() => {
    if (clearTimer.current) clearTimeout(clearTimer.current);
    setResult(null);
    busyRef.current = false;
  }, []);

  const submit = useCallback(
    async (payload: Record<string, string>) => {
      busyRef.current = true;
      let data: ScanResult;
      try {
        const r = await fetch("/api/door/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scan_id: crypto.randomUUID(), local_time: new Date().toISOString(), ...payload }),
        });
        if (r.status === 401) {
          window.location.assign("/scan/join");
          return;
        }
        data = await r.json();
      } catch {
        data = { result: "offline" };
      }
      setResult(data);
      const ok = data.result === "admitted";
      try {
        navigator.vibrate?.(ok ? 80 : [300, 100, 300]);
      } catch {}
      if (clearTimer.current) clearTimeout(clearTimer.current);
      clearTimer.current = setTimeout(dismiss, ok ? 1500 : 4000);
      loadStats();
    },
    [dismiss, loadStats],
  );

  // camera
  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  };
  const start = useCallback(async (mode: "environment" | "user") => {
    setCamErr("");
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = s;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
      setCamOn(true);
      setTorch(false);
    } catch (e) {
      setCamErr((e as Error).message);
      setCamOn(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const W = window as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats?: () => Promise<string[]> } };
      try {
        if (W.BarcodeDetector && (await W.BarcodeDetector.getSupportedFormats?.())?.includes("qr_code")) {
          detectorRef.current = new W.BarcodeDetector({ formats: ["qr_code"] });
        }
      } catch {}
      if (!detectorRef.current) {
        const { BarcodeDetector } = await import("barcode-detector/ponyfill");
        detectorRef.current = new BarcodeDetector({ formats: ["qr_code"] }) as unknown as Detector;
      }
    })();
    const boot = setTimeout(() => {
      start("environment");
      loadStats();
    }, 0);
    const statsId = setInterval(loadStats, 5000);
    const on = () => setOnline(navigator.onLine);
    setTimeout(on, 0);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try {
        lock = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<typeof lock> } }).wakeLock.request("screen");
      } catch {}
    };
    wake();
    const vis = () => document.visibilityState === "visible" && wake();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearTimeout(boot);
      clearInterval(statsId);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
      document.removeEventListener("visibilitychange", vis);
      lock?.release().catch(() => {});
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [start, loadStats]);

  // detection loop
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (!alive) return;
      const v = videoRef.current;
      if (camOn && v && v.readyState >= 2 && detectorRef.current && !busyRef.current && navigator.onLine && !panel) {
        try {
          const codes = await detectorRef.current.detect(v);
          const raw = codes[0]?.rawValue;
          if (raw && !busyRef.current) {
            const now = Date.now();
            if (!(raw === lastRef.current.v && now - lastRef.current.at < 4000)) {
              lastRef.current = { v: raw, at: now };
              await submit({ qr: raw });
            }
          }
        } catch {}
      }
      setTimeout(tick, 120);
    };
    tick();
    return () => {
      alive = false;
    };
  }, [camOn, panel, submit]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {}
  };

  const doSearch = async (q: string) => {
    if (q.trim().length < 2) return setRows([]);
    const r = await fetch(`/api/door/search?q=${encodeURIComponent(q)}`, { cache: "no-store" });
    setRows((await r.json()).results ?? []);
  };

  const r = result;
  const resultName = r?.guest_name ? (r.idx && r.idx > 1 ? r.plus_one_name || text.guestOf.replace("{name}", r.guest_name) : r.guest_name) : "";
  const special = r?.category && /vip|press|media/i.test(r.category);

  return (
    <main className="fixed inset-0 bg-black text-white flex flex-col select-none">
      <header className="flex items-center gap-2 px-3 py-2 text-xs bg-[#16161a]">
        <span className={`w-2.5 h-2.5 rounded-full ${online ? "bg-green-500" : "bg-yellow-400"}`} />
        <div className="leading-tight">
          <div className="font-semibold text-sm">{props.eventName}</div>
          <div className="text-white/60">
            {props.gateName} · {props.staffName}
          </div>
        </div>
        <div className="ms-auto text-end leading-tight">
          <div className="text-lg font-bold">
            {stats ? `${stats.admitted} / ${stats.expected}` : "…"}
          </div>
          <div className="text-white/60">
            {stats ? `${stats.expected - stats.admitted} ${text.remaining}` : ""}
          </div>
        </div>
      </header>
      {!online && <div className="bg-yellow-400 text-black text-center text-sm py-1">{text.offline}</div>}

      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        {camOn && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-[65vmin] h-[65vmin] border-4 border-white/70 rounded-3xl" />
          </div>
        )}
        {!camOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <button className="btn btn-primary text-lg px-6 py-3" onClick={() => start(facing)}>
              {text.startCamera}
            </button>
            {camErr && <p className="text-xs text-white/60">{camErr}</p>}
          </div>
        )}

        {r && (
          <button
            onClick={dismiss}
            className={`absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center ${COLORS[r.result] ?? "bg-red-600"}`}
          >
            <div className="text-4xl font-black mb-3">{label(r.result)}</div>
            {resultName && <div className="text-2xl font-semibold">{resultName}</div>}
            {special && <div className="mt-2 px-3 py-1 rounded-full bg-black/30 text-lg font-bold">{r.category}</div>}
            {r.seat_label && (
              <div className="mt-4">
                <div className="text-sm opacity-80">{text.seat}</div>
                <div className="text-7xl font-black ltr">{r.seat_label}</div>
              </div>
            )}
            {r.result === "already_used" && r.first_time && (
              <div className="mt-4 text-lg">
                {text.firstScan
                  .replace("{time}", new Date(r.first_time).toLocaleTimeString(props.lang === "ar" ? "ar-KW" : "en-GB", { hour: "2-digit", minute: "2-digit" }))
                  .replace("{gate}", r.first_gate ?? "")}
              </div>
            )}
            {r.event_name && <div className="mt-3 text-lg">{r.event_name}</div>}
            {r.reference && <div className="mt-4 text-sm opacity-70 font-mono ltr">{r.reference}</div>}
            {r.message && <div className="mt-2 text-xs opacity-70">{r.message}</div>}
            {r.result !== "admitted" && <div className="mt-6 text-sm opacity-80">{text.scanNext}</div>}
          </button>
        )}

        {panel && (
          <div className="absolute inset-0 z-10 bg-[#16161a] p-4 overflow-y-auto">
            <button className="btn btn-sm mb-3 text-black" onClick={() => { setPanel(""); setRows([]); }}>
              ✕
            </button>
            {panel === "ref" && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = String(new FormData(e.currentTarget).get("ref") ?? "").trim();
                  if (v) {
                    setPanel("");
                    submit({ reference: v });
                  }
                }}
              >
                <input name="ref" className="input text-black font-mono uppercase ltr" placeholder="AB3-7KQ4XM" autoFocus autoCapitalize="characters" />
                <button className="btn btn-primary">OK</button>
              </form>
            )}
            {panel === "search" && (
              <div className="space-y-2">
                <input className="input text-black" placeholder={text.search} autoFocus onChange={(e) => doSearch(e.target.value)} />
                {rows.map((x) => (
                  <div key={x.ticket_id} className="border border-white/20 rounded-lg p-3 flex items-center gap-2">
                    <div className="flex-1">
                      <div className="font-semibold">{x.name}</div>
                      <div className="text-xs text-white/60">
                        {x.category} · <span className="ltr">{x.seat ?? text.freeSeating}</span> · <span className="font-mono ltr">{x.reference}</span>
                      </div>
                    </div>
                    {x.status === "checked_in" ? (
                      <span className="pill pill-green">{text.checkedIn}</span>
                    ) : (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          const reason = window.prompt(text.manualReasonPrompt);
                          if (reason && reason.trim()) {
                            setPanel("");
                            setRows([]);
                            submit({ ticket_id: x.ticket_id, reason: reason.trim() });
                          }
                        }}
                      >
                        {text.admitManually}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="grid grid-cols-4 gap-1 p-2 bg-[#16161a] text-xs">
        <button className="btn btn-sm text-black" onClick={toggleTorch}>
          {text.torch} {torch ? "●" : ""}
        </button>
        <button
          className="btn btn-sm text-black"
          onClick={() => {
            const next = facing === "environment" ? "user" : "environment";
            setFacing(next);
            stop();
            start(next);
          }}
        >
          {text.switchCamera}
        </button>
        <button className="btn btn-sm text-black" onClick={() => setPanel("ref")}>
          {text.manualEntry}
        </button>
        <button className="btn btn-sm text-black" onClick={() => setPanel("search")}>
          {text.search}
        </button>
      </footer>
      <form action={props.leave} className="absolute bottom-14 end-2 z-0">
        <button className="text-[10px] text-white/40 underline">{text.signOut}</button>
      </form>
    </main>
  );
}
