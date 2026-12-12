"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-.793.793-2.828-2.828.793-.793ZM11.379 5.793 3 14.172V17h2.828l8.38-8.379-2.83-2.828Z" />
    </svg>
  );
}

/**
 * Shows a value as plain text with a pencil button. Clicking switches the cell to a small
 * form (the given fields + ✓ Kaydet / ✕ Vazgeç icon buttons); after a successful save it returns to text.
 * Esc cancels. On error the form stays open with everything the user entered; an action may return
 * { error: "…" } to show its own message.
 */
export function InlineEdit({
  action,
  display,
  editLabel,
  children,
}: {
  action: (form: FormData) => Promise<unknown>;
  display: ReactNode;
  /** Accessible name of the pencil button, e.g. "Danışmanı değiştir". */
  editLabel: string;
  /** The form fields (hidden inputs included). */
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (editing) {
      formRef.current?.querySelector<HTMLElement>("select, input:not([type=hidden]), textarea")?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      editBtnRef.current?.focus();
    }
  }, [editing]);

  const close = () => {
    returnFocus.current = true;
    setError(null);
    setEditing(false);
  };

  if (!editing) {
    return (
      <button
        ref={editBtnRef}
        type="button"
        onClick={() => setEditing(true)}
        title={editLabel}
        className="group -mx-1 inline-flex max-w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <span className="min-w-0 truncate">{display}</span>
        <span className="shrink-0 text-zinc-400 transition-colors group-hover:text-blue-700 group-focus-visible:text-blue-700">
          <PencilIcon />
        </span>
        <span className="sr-only">{editLabel}</span>
      </button>
    );
  }

  return (
    <form
      ref={formRef}
      // onSubmit (not the form action prop) so React never resets the fields: on error everything stays as typed.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        startTransition(async () => {
          try {
            const res = await action(fd);
            // An action may return { error } for a validation message the admin should see.
            const msg = res && typeof res === "object" && "error" in res ? (res as { error?: unknown }).error : undefined;
            if (typeof msg === "string" && msg) {
              setError(msg);
              return;
            }
            close();
          } catch {
            setError("Kaydedilemedi, tekrar deneyin.");
          }
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
      className="inline-flex flex-col gap-1"
    >
      <div className="flex items-center gap-1 whitespace-nowrap">
        {children}
        <button
          type="submit"
          disabled={pending}
          title="Kaydet"
          aria-label="Kaydet"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-ink text-cream hover:opacity-90 disabled:opacity-60"
        >
          {pending ? (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-cream border-t-transparent" aria-hidden="true" />
          ) : (
            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
              <path fillRule="evenodd" d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.5 7.57a1 1 0 0 1-1.42.002l-3.5-3.5a1 1 0 1 1 1.414-1.414l2.79 2.79 6.796-6.856a1 1 0 0 1 1.414-.006Z" clipRule="evenodd" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={close}
          disabled={pending}
          title="Vazgeç (Esc)"
          aria-label="Vazgeç"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-zinc-300 text-zinc-600 hover:bg-zinc-100"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </button>
      </div>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </form>
  );
}
