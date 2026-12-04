"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/form";
import Toast, { type ToastData } from "@/components/Toast";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Wraps a server action with pending state, error / success messages and an optional confirm prompt.
 * We submit manually (instead of passing the action to <form action>) so React does not
 * clear the fields when the server returns a validation error.
 */
export default function ActionForm({
  action,
  children,
  className,
  confirm,
  review,
  resetOnSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  /** Shows a review dialog built from the form data; the form only submits after "Confirm". Return null to skip. */
  review?: (fd: FormData) => { title: string; body: React.ReactNode; confirmLabel?: string } | null;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as FormState);
  const ref = useRef<HTMLFormElement>(null);
  const [reviewing, setReviewing] = useState<{ fd: FormData; title: string; body: React.ReactNode; confirmLabel?: string } | null>(null);

  // One toast per server response; closing it marks that response as dismissed.
  const [submits, setSubmits] = useState(0);
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const toast: ToastData | null =
    dismissed === state ? null : state.error ? { id: submits, kind: "error", text: state.error } : state.message ? { id: submits, kind: "success", text: state.message } : null;

  useEffect(() => {
    if (resetOnSuccess && state.message) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        const r = review?.(fd);
        if (r) {
          setReviewing({ fd, ...r });
          return;
        }
        setSubmits((n) => n + 1);
        startTransition(() => formAction(fd));
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation">
          <div role="dialog" aria-modal="true" aria-label={reviewing.title} className="max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">{reviewing.title}</h2>
            <div className="text-sm text-neutral-700">{reviewing.body}</div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100" onClick={() => setReviewing(null)}>
                Go back and check
              </button>
              <button
                type="button"
                autoFocus
                className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
                onClick={() => {
                  const fd = reviewing.fd;
                  setReviewing(null);
                  setSubmits((n) => n + 1);
                  startTransition(() => formAction(fd));
                }}
              >
                {reviewing.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
      {state.details && state.details.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-red-600">
          {state.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
      {toast && <Toast key={toast.id} toast={toast} onClose={() => setDismissed(state)} />}
    </form>
  );
}
