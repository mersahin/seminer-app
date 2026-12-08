"use client";

import { useEffect, useState } from "react";
import { Countdown } from "./Countdown";

type Texts = { title: string; hint: string; startsAt: string; opening: string; waiting: string; join: string };

/**
 * Personal link before the meeting opens: big countdown to the moment the
 * link opens, then sends the visitor back to their own /j/{token} link, which
 * the server answers with the meeting redirect (and logs the click).
 *
 * - Uses the server clock (serverNow) so a wrong device clock does not matter.
 * - Waits a random 0–3 s after zero so hundreds of open tabs do not hit the
 *   server in the same second.
 * - If the seminar has no meeting URL yet, it re-checks once a minute instead
 *   of redirecting in a loop.
 */
export function EntryCountdown({
  token,
  openAtIso,
  startsLabel,
  title,
  serverNow,
  hasMeeting,
  live,
  locale,
  d,
}: {
  token: string;
  openAtIso: string;
  startsLabel: string;
  title: string;
  serverNow: number;
  hasMeeting: boolean;
  live: boolean;
  locale: string;
  d: Texts;
}) {
  const openAt = new Date(openAtIso).getTime();
  const [offset] = useState(() => serverNow - Date.now());
  const [state, setState] = useState<"waiting" | "opening" | "no-link">(live ? (hasMeeting ? "opening" : "no-link") : "waiting");
  const target = `/j/${token}`;

  useEffect(() => {
    const go = (auto: boolean) => window.location.replace(auto ? `${target}?auto=1` : target);
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;
    let fired = false;
    const check = () => {
      const now = Date.now() + offset;
      if (fired || now < openAt) {
        if (!fired) {
          const left = openAt - now;
          const h = Math.floor(left / 3600000);
          const m = Math.floor((left % 3600000) / 60000);
          const s = Math.floor((left % 60000) / 1000);
          const pad = (n: number) => String(n).padStart(2, "0");
          document.title = `${h > 23 ? `${Math.floor(h / 24)}g ` : ""}${pad(h % 24)}:${pad(m)}:${pad(s)} · ${title}`;
        }
        return;
      }
      fired = true;
      if (hasMeeting) {
        setState("opening");
        redirectTimer = setTimeout(() => go(false), Math.random() * 3000);
      } else {
        setState("no-link");
        // Ask the server again in a minute (it decides whether the link is there now).
        redirectTimer = setTimeout(() => go(true), 60000 + Math.random() * 5000);
      }
    };
    check();
    const id = setInterval(check, 1000);
    // Returning to a tab that slept in the background: check right away.
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      clearTimeout(redirectTimer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [openAt, offset, hasMeeting, target, title]);

  return (
    <div aria-live="polite">
      <p className="text-xs uppercase tracking-[0.25em] text-gold">{d.title}</p>
      {state === "waiting" ? (
        <>
          <div className="mt-4">
            <Countdown iso={openAtIso} locale={locale} tone="dark" offsetMs={offset} big />
          </div>
          <p className="mt-4 text-sm text-cream/80">{d.hint}</p>
          <p className="mt-2 text-sm text-cream/60">
            {d.startsAt}: <span className="font-medium text-cream">{startsLabel}</span>
          </p>
        </>
      ) : state === "opening" ? (
        <div className="mt-4 flex items-center gap-3">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-gold border-t-transparent" />
          <p className="font-display text-2xl">{d.opening}</p>
          <a href={target} className="ml-auto rounded-xl bg-gold px-4 py-2 font-semibold text-ink">{d.join}</a>
        </div>
      ) : (
        <p className="mt-4 text-cream/80">{d.waiting}</p>
      )}
    </div>
  );
}
