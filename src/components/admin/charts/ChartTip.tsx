"use client";

import { useRef, useState } from "react";

/** Hover/focus tooltip for any descendant carrying `data-tip` (newline-separated lines). */
export function ChartTip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);

  function show(target: EventTarget | null, clientX?: number, clientY?: number) {
    const el = (target as HTMLElement | null)?.closest?.("[data-tip]") as HTMLElement | null;
    const box = ref.current?.getBoundingClientRect();
    if (!el || !box) return setTip(null);
    const r = el.getBoundingClientRect();
    const raw = (clientX ?? r.left + r.width / 2) - box.left;
    const x = Math.max(70, Math.min(raw, box.width - 70));
    const y = (clientY ?? r.top) - box.top;
    setTip({ text: el.dataset.tip ?? "", x, y });
  }

  return (
    <div
      ref={ref}
      className={`relative ${className}`}
      onPointerMove={(e) => show(e.target, e.clientX, e.clientY)}
      onPointerLeave={() => setTip(null)}
      onFocus={(e) => show(e.target)}
      onBlur={() => setTip(null)}
    >
      {children}
      {tip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-pre-line rounded-lg bg-ink px-3 py-2 text-xs leading-5 text-white shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}
