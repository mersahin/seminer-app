"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Safety net for forms: every change is saved as a draft in the browser. If the save fails in any
 * way (server error, crash page, lost connection, tab closed, reload), the next time the same form
 * opens the draft is put back and a small banner says so. The draft is removed only after a
 * successful save (see <ClearFormDrafts/>) or when the user discards it.
 *
 * Admin forms use localStorage; the public registration form uses sessionStorage (personal data
 * stays only in that browser tab and is gone when it closes).
 */
type Store = "local" | "session";
const SKIP = new Set(["_turnstile", "cf-turnstile-response", "password", "currentPassword", "newPassword"]);
const PREFIX = "form-draft:";

function storage(kind: Store): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function snapshot(form: HTMLFormElement): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name || SKIP.has(el.name) || el.name.startsWith("_") || el.name.startsWith("$ACTION") || el.type === "password" || el.type === "file" || el.type === "submit") continue;
    if (el.type === "hidden" && el.name !== "formFields") continue;
    if (el.type === "checkbox") (out[el.name] ??= []).push(el.checked ? `on:${el.value}` : `off:${el.value}`);
    else if (el.type === "radio") {
      if (el.checked) out[el.name] = [el.value];
      else out[el.name] ??= [];
    } else (out[el.name] ??= []).push(el.value);
  }
  return out;
}

function apply(form: HTMLFormElement, data: Record<string, string[]>) {
  const seen: Record<string, number> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    const vals = el.name ? data[el.name] : undefined;
    if (!vals || el.name === "formFields") continue;
    if (el.type === "radio") el.checked = vals.includes(el.value);
    else if (el.type === "checkbox") {
      const v = vals.find((x) => x.endsWith(`:${el.value}`));
      if (v) el.checked = v.startsWith("on:");
    } else {
      const i = (seen[el.name] = (seen[el.name] ?? -1) + 1);
      if (vals[i] !== undefined) el.value = vals[i];
    }
  }
}

/**
 * Wire a form to a draft. Returns the restored draft (or null) so components with React state
 * (e.g. the seminar's custom fields list) can take their part back, plus a discard function.
 */
export function useFormDraft(
  ref: RefObject<HTMLFormElement | null>,
  key: string,
  kind: Store = "local",
  onRestore?: (data: Record<string, string[]>) => void,
) {
  const onRestoreRef = useRef(onRestore);
  useEffect(() => {
    onRestoreRef.current = onRestore;
  });
  const [restored, setRestored] = useState<Record<string, string[]> | null>(null);
  const ready = useRef(false);
  const stopped = useRef(false);
  const fullKey = PREFIX + key;

  useEffect(() => {
    const form = ref.current;
    const st = storage(kind);
    if (!form || !st) return;
    const initial = JSON.stringify(snapshot(form));
    try {
      const raw = st.getItem(fullKey);
      if (raw) {
        const data = JSON.parse(raw) as { v: Record<string, string[]> };
        if (JSON.stringify(data.v) !== initial) {
          apply(form, data.v);
          queueMicrotask(() => {
            setRestored(data.v);
            onRestoreRef.current?.(data.v);
          });
        }
      }
    } catch {}
    ready.current = true;
    const save = () => {
      if (!ready.current || stopped.current) return;
      const now = snapshot(form);
      try {
        if (JSON.stringify(now) === initial) st.removeItem(fullKey);
        else st.setItem(fullKey, JSON.stringify({ v: now, t: Date.now() }));
      } catch {}
    };
    // React state (custom fields) updates hidden inputs after render: also save shortly after.
    const later = () => setTimeout(save, 0);
    for (const ev of ["input", "change", "click"]) form.addEventListener(ev, later);
    form.addEventListener("submit", save);
    return () => {
      for (const ev of ["input", "change", "click"]) form.removeEventListener(ev, later);
      form.removeEventListener("submit", save);
    };
  }, [ref, fullKey, kind]);

  const discard = () => {
    stopped.current = true;
    try {
      storage(kind)?.removeItem(fullKey);
    } catch {}
    window.location.reload();
  };
  return { restored, discard };
}

export function DraftBanner({ show, onDiscard, lang = "tr" }: { show: boolean; onDiscard: () => void; lang?: "tr" | "de" }) {
  if (!show) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <span>
        {lang === "de"
          ? "Ihre zuletzt eingegebenen Angaben wurden wiederhergestellt."
          : "Kaydedilmemiş son girdileriniz geri yüklendi. Kontrol edip kaydedebilirsiniz."}
      </span>
      <button type="button" className="underline" onClick={onDiscard}>
        {lang === "de" ? "Verwerfen" : "Taslağı sil"}
      </button>
    </div>
  );
}

/** Rendered on the page a successful save leads to: removes the drafts that save has made obsolete. */
export function ClearFormDrafts({ keys = [], prefix, kind = "local" }: { keys?: string[]; prefix?: string; kind?: Store }) {
  const joined = keys.join("\n");
  useEffect(() => {
    const st = storage(kind);
    if (!st) return;
    try {
      for (const k of joined ? joined.split("\n") : []) st.removeItem(PREFIX + k);
      if (prefix)
        for (let i = st.length - 1; i >= 0; i--) {
          const k = st.key(i);
          if (k?.startsWith(PREFIX + prefix)) st.removeItem(k);
        }
    } catch {}
  }, [joined, prefix, kind]);
  return null;
}
