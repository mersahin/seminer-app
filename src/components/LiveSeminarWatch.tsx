"use client";

import { useEffect } from "react";

/**
 * Keeps an open public page in step with admin edits: asks /api/live about once a minute (and
 * when the tab becomes visible again) and reloads the page when the seminar's time, meeting link
 * or status changed. Form input survives the reload (form drafts).
 */
export function LiveSeminarWatch({ query, version, reloadTo, everyMs = 60_000 }: { query: string; version: string; reloadTo?: string; everyMs?: number }) {
  useEffect(() => {
    let stopped = false;
    let last = 0;
    const check = async () => {
      if (stopped || document.visibilityState === "hidden" || Date.now() - last < 5_000) return;
      last = Date.now();
      try {
        const r = await fetch(`/api/live?${query}`, { cache: "no-store" });
        if (!r.ok) return;
        const { v } = (await r.json()) as { v: string | null };
        if (v && v !== version && !stopped) {
          stopped = true;
          if (reloadTo) window.location.replace(reloadTo);
          else window.location.reload();
        }
      } catch {
        // offline for a moment: try again next round
      }
    };
    // spread the requests of many open tabs
    const id = setInterval(check, everyMs + Math.floor(Math.random() * 10_000));
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [query, version, reloadTo, everyMs]);
  return null;
}
