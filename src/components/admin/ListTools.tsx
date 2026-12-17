import Link from "next/link";
import type { ReactNode } from "react";

/** Admin lists: page size, page parsing, pager and summary chips shared by every table. */
export const PAGE_SIZE = 50;

export function parsePage(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Page numbers to show: first, last, current ±1, with gaps (null). */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const out: (number | null)[] = [];
  let prev = 0;
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - prev > 1) out.push(null);
    out.push(p);
    prev = p;
  }
  return out;
}

/**
 * "1–50 / 210" + ← 1 … 4 5 6 … 9 →. Renders nothing for a single page unless `always`.
 * `href(p)` builds the link for page p (keep the current filters in it).
 */
export function Pager({
  page,
  total,
  pageSize = PAGE_SIZE,
  href,
  noun = "kayıt",
  always = false,
}: {
  page: number;
  total: number;
  pageSize?: number;
  href: (p: number) => string;
  noun?: string;
  always?: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1 && !always) return null;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const btn = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-zinc-200 px-2 text-sm hover:bg-sand/60";
  return (
    <nav aria-label="Sayfalar" className="flex flex-wrap items-center gap-1 px-3 py-2 text-sm" data-testid="pager">
      <span className="mr-2 text-ink-soft tabular-nums">
        {from.toLocaleString("tr-TR")}–{to.toLocaleString("tr-TR")} / {total.toLocaleString("tr-TR")} {noun}
      </span>
      {pages > 1 && (
        <span className="ml-auto flex flex-wrap items-center gap-1">
          {page > 1 ? <Link className={btn} href={href(page - 1)} aria-label="Önceki sayfa">←</Link> : <span className={`${btn} opacity-40`}>←</span>}
          {pageWindow(page, pages).map((p, i) =>
            p == null ? (
              <span key={`gap${i}`} className="px-1 text-zinc-400">…</span>
            ) : p === page ? (
              <span key={p} aria-current="page" className={`${btn} border-ink bg-ink font-semibold text-cream`}>{p}</span>
            ) : (
              <Link key={p} className={btn} href={href(p)}>{p}</Link>
            ),
          )}
          {page < pages ? <Link className={btn} href={href(page + 1)} aria-label="Sonraki sayfa">→</Link> : <span className={`${btn} opacity-40`}>→</span>}
        </span>
      )}
    </nav>
  );
}

export type Chip = { label: string; value: number | string; href?: string; active?: boolean; tone?: "default" | "warn" | "ok" | "bad"; title?: string };

/** Compact summary counts on top of a list; chips with href act as quick filters. */
export function SummaryChips({ items, className = "" }: { items: Chip[]; className?: string }) {
  const tone = {
    default: "",
    warn: "text-amber-800",
    ok: "text-green-800",
    bad: "text-red-700",
  } as const;
  return (
    <div className={`flex flex-wrap gap-1.5 text-sm ${className}`} data-testid="summary-chips">
      {items.map((c) => {
        const inner: ReactNode = (
          <>
            <span className={`font-semibold tabular-nums ${c.active ? "" : tone[c.tone ?? "default"]}`}>{typeof c.value === "number" ? c.value.toLocaleString("tr-TR") : c.value}</span>
            <span className={c.active ? "" : "text-ink-soft"}>{c.label}</span>
          </>
        );
        const cls = `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${c.active ? "border-ink bg-ink text-cream" : "border-zinc-200 bg-white"}`;
        return c.href ? (
          <Link key={c.label} href={c.href} title={c.title} aria-current={c.active ? "true" : undefined} className={`${cls} ${c.active ? "" : "hover:border-ink/40 hover:bg-sand/50"}`}>
            {inner}
          </Link>
        ) : (
          <span key={c.label} title={c.title} className={cls}>{inner}</span>
        );
      })}
    </div>
  );
}
