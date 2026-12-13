"use client";

import { useEffect, useState } from "react";

const units = [
  { k: "d", tr: "gün", de: "Tage", ms: 86400000 },
  { k: "h", tr: "saat", de: "Std", ms: 3600000 },
  { k: "m", tr: "dakika", de: "Min", ms: 60000 },
  { k: "s", tr: "saniye", de: "Sek", ms: 1000 },
];

/** offsetMs corrects the viewer's clock (server time minus device time). */
export function Countdown({ iso, locale = "tr", tone = "light", offsetMs = 0, big = false }: { iso: string; locale?: string; tone?: "light" | "dark"; offsetMs?: number; big?: boolean }) {
  const target = new Date(iso).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offsetMs);
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [offsetMs]);
  const total = now == null ? 0 : Math.max(0, target - now);
  // Hide the "days" box once the target is less than a day away.
  const shown = total < 86400000 && now != null ? units.slice(1) : units;
  const parts = shown.map((u, i) => {
    const bigger = i === 0 ? Infinity : shown[i - 1].ms;
    return { ...u, v: Math.floor((total % bigger) / u.ms) };
  });
  const box = tone === "dark" ? "bg-white/10 text-white" : "bg-white text-ink border border-ink/10";
  const sub = tone === "dark" ? "text-white/60" : "text-ink/50";
  return (
    <div className={`flex ${big ? "gap-2 sm:gap-3" : "gap-2"}`} aria-label="countdown">
      {parts.map((p) => (
        <div key={p.k} className={`${big ? "min-w-0 flex-1 rounded-2xl px-1 py-3 sm:min-w-[84px] sm:px-2" : "min-w-[64px] rounded-xl px-3 py-2"} text-center ${box}`}>
          <div className={`font-display tabular-nums ${big ? "text-3xl min-[400px]:text-4xl sm:text-5xl" : "text-2xl sm:text-3xl"}`} suppressHydrationWarning>
            {now == null ? "–" : String(p.v).padStart(2, "0")}
          </div>
          <div className={`text-[11px] uppercase tracking-wider ${sub}`}>{locale === "de" ? p.de : p.tr}</div>
        </div>
      ))}
    </div>
  );
}
