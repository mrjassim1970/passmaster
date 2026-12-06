"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          window.prompt("", text);
        }
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? done : label}
    </button>
  );
}

/** Re-renders the server page every `seconds` while the tab is visible. */
export function Refresher({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

/** Submit button that asks for confirmation first. */
export function ConfirmButton({ label, question, className = "btn btn-sm" }: { label: string; question: string; className?: string }) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(question)) e.preventDefault();
      }}
    >
      {label}
    </button>
  );
}

/** Shows a large QR; tap to view full screen. */
export function QrView({ svg, hint }: { svg: string; hint: string }) {
  const [full, setFull] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setFull(true)} className="block w-full max-w-[280px] mx-auto bg-white rounded-lg">
        <span className="block [&>svg]:w-full [&>svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg }} />
      </button>
      <p className="text-xs text-center text-muted mt-1">{hint}</p>
      {full && (
        <button
          type="button"
          onClick={() => setFull(false)}
          className="fixed inset-0 z-50 bg-white flex items-center justify-center p-4"
        >
          <span className="block w-full max-w-[90vmin] [&>svg]:w-full [&>svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg }} />
        </button>
      )}
    </>
  );
}
