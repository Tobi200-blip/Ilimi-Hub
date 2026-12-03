"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { btnPrimary } from "@/lib/ui";
import { BRAND_NAME } from "@/lib/brand";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// Shows a one-tap "Add to home screen" card on Android/Chrome, and a how-to hint on iPhones.
const noopSubscribe = () => () => {};

// What kind of device this is. The server always says "hidden", so nothing flashes before hydration.
function deviceMode(): "hidden" | "ios" | "other" {
  let dismissed = false;
  try {
    dismissed = localStorage.getItem("omowex-install-dismissed") === "1";
  } catch {}
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (dismissed || standalone) return "hidden";
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "other";
}

export default function InstallPrompt() {
  const mode = useSyncExternalStore(noopSubscribe, deviceMode, () => "hidden" as const);
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function dismiss() {
    try {
      localStorage.setItem("omowex-install-dismissed", "1");
    } catch {}
    setClosed(true);
  }

  // Nothing to offer on desktop browsers that don't support installing.
  if (closed || mode === "hidden" || (!evt && mode !== "ios")) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-800">
      <p className="min-w-0">
        {evt ? `Install ${BRAND_NAME} on your phone for quick access.` : "To install: tap Share, then “Add to Home Screen”."}
      </p>
      <div className="flex shrink-0 gap-2">
        {evt && (
          <button
            className={btnPrimary}
            onClick={async () => {
              await evt.prompt();
              await evt.userChoice;
              setEvt(null);
              dismiss();
            }}
          >
            Install
          </button>
        )}
        <button className="px-2 text-xs underline" onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
