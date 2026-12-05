"use client";

import { useEffect, useState } from "react";

const units = [
  { k: "d", tr: "gün", de: "Tage", ms: 86400000 },
  { k: "h", tr: "saat", de: "Std", ms: 3600000 },
  { k: "m", tr: "dakika", de: "Min", ms: 60000 },
  { k: "s", tr: "saniye", de: "Sek", ms: 1000 },
];

export function Countdown({ iso, locale = "tr", tone = "light" }: { iso: string; locale?: string; tone?: "light" | "dark" }) {
  const target = new Date(iso).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const total = now == null ? 0 : Math.max(0, target - now);
  const parts = units.map((u, i) => {
    const bigger = i === 0 ? Infinity : units[i - 1].ms;
    return { ...u, v: Math.floor((total % bigger) / u.ms) };
  });
  const box = tone === "dark" ? "bg-white/10 text-white" : "bg-white text-ink border border-ink/10";
  const sub = tone === "dark" ? "text-white/60" : "text-ink/50";
  return (
    <div className="flex gap-2" aria-label="countdown">
      {parts.map((p) => (
        <div key={p.k} className={`min-w-[64px] rounded-xl px-3 py-2 text-center ${box}`}>
          <div className="font-display text-2xl tabular-nums sm:text-3xl" suppressHydrationWarning>
            {now == null ? "–" : String(p.v).padStart(2, "0")}
          </div>
          <div className={`text-[11px] uppercase tracking-wider ${sub}`}>{locale === "de" ? p.de : p.tr}</div>
        </div>
      ))}
    </div>
  );
}
