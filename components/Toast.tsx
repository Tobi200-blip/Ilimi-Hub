"use client";
import { useEffect, useRef } from "react";

export type ToastData = { id: number; kind: "success" | "error"; text: string };

/**
 * A short message pinned to the top of the screen. Success fades away on its own; errors stay until dismissed,
 * so nobody misses a failure. Rendered by ActionForm, so every form in the app gets it.
 */
export default function Toast({ toast, onClose }: { toast: ToastData; onClose: () => void }) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (toast.kind === "error") return;
    // Longer messages (like an import summary) stay a little longer.
    const ms = Math.min(10000, 3200 + toast.text.length * 25);
    const t = setTimeout(() => close.current(), ms);
    return () => clearTimeout(t);
  }, [toast.id, toast.kind, toast.text]);

  const ok = toast.kind === "success";
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-3">
      <div
        role={ok ? "status" : "alert"}
        className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg px-4 py-3 text-sm text-white shadow-lg ${ok ? "bg-brand-700" : "bg-red-700"}`}
      >
        <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ok ? "bg-accent text-white" : "bg-white/25"}`}>
          {ok ? "✓" : "!"}
        </span>
        <p className="min-w-0 flex-1 whitespace-pre-line break-words">{toast.text}</p>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="-mr-1 shrink-0 rounded px-1 text-lg leading-none text-white/80 hover:text-white">
          ×
        </button>
      </div>
    </div>
  );
}
