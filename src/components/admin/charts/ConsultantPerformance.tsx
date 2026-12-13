"use client";

import { useState } from "react";
import type { ConsultantDayPoint } from "@/lib/stats";

export type PerformanceRow = {
  id: string;
  name: string;
  /** Registrations through the consultant's own link. */
  own: number;
  /** Registrations assigned from the pool. */
  pool: number;
  /** Registration page opens through the consultant's own link. */
  clicks: number;
  joins: number;
  /** Own-link traffic per channel, largest first. */
  channels: { label: string; clicks: number; regs: number }[];
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", ...opts }).format(new Date(`${d}T00:00:00Z`));
const n = (v: number) => v.toLocaleString("tr-TR");

function niceMax(v: number) {
  if (v <= 4) return 4;
  const raw = v / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * mag >= raw)! * mag;
  return Math.ceil(step) * 4;
}

/** Sum of the last `k` days vs the `k` days before: the "is it speeding up or slowing down" answer. */
function trend(points: ConsultantDayPoint[], k = 7) {
  const sum = (arr: ConsultantDayPoint[], key: "clicks" | "regs") => arr.reduce((a, p) => a + p[key], 0);
  const last = points.slice(-k);
  const prev = points.slice(-2 * k, -k);
  return { clicks: sum(last, "clicks"), regs: sum(last, "regs"), prevClicks: sum(prev, "clicks"), prevRegs: sum(prev, "regs"), hasPrev: prev.length > 0 };
}

function Delta({ now, before }: { now: number; before: number }) {
  if (now === before) return <span className="text-white/60">(=)</span>;
  const up = now > before;
  return <span className={up ? "text-emerald-300" : "text-amber-300"}>{up ? "▲" : "▼"} {before > 0 ? `%${Math.abs(Math.round(((now - before) / before) * 100))}` : "yeni"}</span>;
}

const W = 300;
const H = 120;
const PAD = { l: 26, r: 8, t: 8, b: 18 };

/** Two lines on one count axis: link clicks (dashed, neutral) and registrations (series-1, dots). */
function DailyLines({ points }: { points: ConsultantDayPoint[] }) {
  const max = niceMax(Math.max(0, ...points.map((p) => Math.max(p.clicks, p.regs))));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const path = (key: "clicks" | "regs") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");
  const labels = points.length <= 1 ? [0] : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Günlük tıklama ve kayıt">
      {[0, max / 2, max].map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={t === 0 ? 0.35 : 0.12} />
          <text x={PAD.l - 5} y={y(t)} dy="0.32em" textAnchor="end" fontSize="9" fill="currentColor" fillOpacity={0.7}>
            {t}
          </text>
        </g>
      ))}
      {labels.map((i) => (
        <text key={i} x={x(i)} y={H - 4} textAnchor={i === 0 && points.length > 1 ? "start" : i === points.length - 1 && points.length > 1 ? "end" : "middle"} fontSize="9" fill="currentColor" fillOpacity={0.7}>
          {fmtDay(points[i].day, { day: "numeric", month: "short" })}
        </text>
      ))}
      <path d={path("clicks")} fill="none" stroke="#c9d1e3" strokeWidth={2} strokeDasharray="4 3" strokeLinejoin="round" strokeLinecap="round" />
      <path d={path("regs")} fill="none" stroke="#e98a73" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (p.regs > 0 ? <circle key={p.day} cx={x(i)} cy={y(p.regs)} r={2.5} fill="#e98a73" /> : null))}
    </svg>
  );
}

function Popover({ row, points, above }: { row: PerformanceRow; points: ConsultantDayPoint[]; above: boolean }) {
  const t = trend(points);
  const conv = pct(row.own, row.clicks);
  return (
    <div
      role="tooltip"
      className={`pointer-events-none absolute inset-x-0 z-30 rounded-xl sm:left-40 sm:right-auto sm:w-[22rem] bg-ink p-3 text-xs leading-5 text-white shadow-xl ${above ? "bottom-full mb-2" : "top-full mt-2"}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <b className="text-sm">{row.name}</b>
        <span className="text-white/70">{conv != null ? `form oranı %${conv}` : "henüz tıklama yok"}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-white/80">
        <span className="inline-flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="#c9d1e3" strokeWidth="2" strokeDasharray="4 3" /></svg>Link tıklaması</span>
        <span className="inline-flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="#e98a73" strokeWidth="2" /></svg>Kayıt (kendi linki)</span>
      </div>
      {points.length > 0 && (t.clicks + t.regs + t.prevClicks + t.prevRegs > 0 || points.some((p) => p.clicks || p.regs)) ? (
        <>
          <div className="mt-2 text-white/90">
            <DailyLines points={points} />
          </div>
          <div className="mt-1 space-y-0.5 text-white/85">
            <div>
              Son 7 gün: <b>{n(t.clicks)}</b> tıklama {t.hasPrev && <Delta now={t.clicks} before={t.prevClicks} />} · <b>{n(t.regs)}</b> kayıt {t.hasPrev && <Delta now={t.regs} before={t.prevRegs} />}
            </div>
            {t.hasPrev && <div className="text-white/60">Önceki 7 gün: {n(t.prevClicks)} tıklama · {n(t.prevRegs)} kayıt</div>}
          </div>
        </>
      ) : (
        <p className="mt-2 text-white/70">Bu danışmanın linkinden henüz tıklama veya kayıt yok.</p>
      )}
      <div className="mt-1 text-white/85">
        Havuzdan atanan: {n(row.pool)} · Toplantıya katılan: {n(row.joins)}
      </div>
      {row.channels.length > 0 && (
        <div className="mt-1 text-white/85">
          Kanallar: {row.channels.slice(0, 4).map((c) => `${c.label} ${n(c.clicks)}${c.regs ? `/${n(c.regs)}` : ""}`).join(" · ")}
          <span className="text-white/55"> (tıklama/kayıt)</span>
        </div>
      )}
    </div>
  );
}

/**
 * Consultant leaderboard: registrations (own link + pool) as stacked bars, with link clicks and
 * click→registration rate beside them. Hovering (or tapping) a row shows that consultant's daily
 * clicks and registrations as a line chart, with the last 7 days compared to the 7 before.
 */
export function ConsultantPerformance({ rows, series }: { rows: PerformanceRow[]; series: Record<string, ConsultantDayPoint[]> }) {
  const [active, setActive] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const sorted = [...rows].sort((a, b) => b.own + b.pool - (a.own + a.pool) || b.clicks - a.clicks);
  const max = Math.max(1, ...sorted.map((r) => r.own + r.pool));
  const shown = pinned ?? active;
  const totClicks = rows.reduce((a, r) => a + r.clicks, 0);
  const totOwn = rows.reduce((a, r) => a + r.own, 0);
  const totConv = pct(totOwn, totClicks);
  const cols = "grid grid-cols-[1.25rem_minmax(0,1fr)_2.5rem_3.25rem_3rem] items-center gap-2 sm:grid-cols-[1.5rem_minmax(7rem,11rem)_1fr_3rem_4rem_4.5rem] sm:gap-3";

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Danışman sıralaması</h2>
          <p className="text-sm text-ink-soft">
            Kayıtlar, link tıklamaları ve form doldurma oranı. Günlük grafik için ismin üzerine gelin (telefonda dokunun).
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-series-1" />Danışman linki</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-series-2" />Genel link (havuz)</span>
        </div>
      </div>
      {sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-soft">Henüz danışman yok.</p>
      ) : (
        <div className="text-sm" onPointerLeave={() => setActive(null)}>
          <div className={`${cols} border-b border-ink/10 pb-1.5 text-xs text-ink-soft`}>
            <span />
            <span>Danışman</span>
            <span className="hidden sm:block" />
            <span className="text-right" title="Toplam kayıt (kendi linki + havuz)">Kayıt</span>
            <span className="text-right" title="Danışmanın kendi linkiyle kayıt sayfasının açılma sayısı (her açılış sayılır)">Tıklama</span>
            <span className="text-right" title="Kendi linkinden gelen kayıt / kendi linkinin tıklanması">Form oranı</span>
          </div>
          <ol className="mt-1.5 space-y-1">
            {sorted.map((r, i) => {
              const total = r.own + r.pool;
              const conv = pct(r.own, r.clicks);
              const open = shown === r.id;
              return (
                <li
                  key={r.id}
                  tabIndex={0}
                  className={`relative ${cols} cursor-default rounded-md py-1 outline-none hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05] ${open ? "bg-ink/[0.04]" : ""}`}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setActive(r.id)}
                  onFocus={() => setActive(r.id)}
                  onBlur={() => setActive((a) => (a === r.id ? null : a))}
                  onClick={() => setPinned((p) => (p === r.id ? null : r.id))}
                  onKeyDown={(e) => e.key === "Escape" && (setPinned(null), setActive(null))}
                >
                  <span className="text-right text-xs tabular-nums text-ink-soft">{i + 1}</span>
                  <span className="truncate font-medium underline decoration-ink/20 decoration-dotted underline-offset-4">{r.name}</span>
                  <div className="hidden h-4 gap-[2px] sm:flex" style={{ width: `${(total / max) * 100}%` }}>
                    {r.own > 0 && <div className="h-full bg-series-1" style={{ flexGrow: r.own, borderRadius: r.pool ? "0" : "0 4px 4px 0" }} />}
                    {r.pool > 0 && <div className="h-full rounded-r-[4px] bg-series-2" style={{ flexGrow: r.pool }} />}
                  </div>
                  <span className="text-right font-semibold tabular-nums">{n(total)}</span>
                  <span className="text-right tabular-nums">{n(r.clicks)}</span>
                  <span className="text-right tabular-nums text-ink-soft">{conv == null ? "–" : `%${conv}`}</span>
                  {open && <Popover row={r} points={series[r.id] ?? []} above={i >= 3 && i >= sorted.length - 3} />}
                </li>
              );
            })}
          </ol>
          <div className={`${cols} mt-1.5 border-t border-ink/10 pt-1.5 text-xs text-ink-soft`}>
            <span />
            <span>Toplam (danışman linkleri)</span>
            <span className="hidden sm:block" />
            <span className="text-right tabular-nums">{n(rows.reduce((a, r) => a + r.own + r.pool, 0))}</span>
            <span className="text-right tabular-nums">{n(totClicks)}</span>
            <span className="text-right tabular-nums">{totConv == null ? "–" : `%${totConv}`}</span>
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            Tıklama: kayıt sayfasının danışman linkiyle her açılışı (aynı kişinin tekrar açması da sayılır, link önizlemeleri sayılmaz). Form oranı: kendi linkinden gelen kayıt ÷ tıklama.
          </p>
        </div>
      )}
    </section>
  );
}
