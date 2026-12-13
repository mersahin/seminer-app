import type { DailyPoint, Funnel } from "@/lib/stats";
import { ChartTip } from "./ChartTip";

const SERIES = [
  { key: "own" as const, label: "Danışman linki", color: "bg-series-1" },
  { key: "pool" as const, label: "Genel link (havuz)", color: "bg-series-2" },
];

function niceMax(v: number) {
  if (v <= 4) return 4;
  const raw = v / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * mag >= raw)! * mag);
  return Math.ceil(step) * 4;
}

const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", ...opts }).format(new Date(`${d}T00:00:00Z`));

export function Legend() {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-ink-soft">
      {SERIES.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${s.color}`} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/** Stacked daily columns (own vs pool) on one axis, with hover tooltips and a table view. */
export function DailyRegistrations({ data, title }: { data: DailyPoint[]; title: string }) {
  const total = data.reduce((a, d) => a + d.own + d.pool, 0);
  const max = niceMax(Math.max(0, ...data.map((d) => d.own + d.pool)));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  const best = data.reduce<DailyPoint | null>((b, d) => (!b || d.own + d.pool > b.own + b.pool ? d : b), null);

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-ink-soft">
            {total} kayıt{best && best.own + best.pool > 0 ? ` · en yoğun gün ${fmtDay(best.day, { day: "numeric", month: "short" })} (${best.own + best.pool})` : ""}
          </p>
        </div>
        <Legend />
      </div>
      {data.length === 0 || total === 0 ? (
        <p className="py-10 text-center text-sm text-ink-soft">Henüz kayıt yok.</p>
      ) : (
        <ChartTip>
          <div className="flex gap-2">
            <div className="relative h-48 w-8 shrink-0 text-right text-[11px] tabular-nums text-ink-soft">
              {ticks.map((t) => (
                <span key={t} className="absolute right-0" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>
                  {t}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-48">
                {ticks.map((t) => (
                  <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-ink/30" : "border-ink/[0.07]"}`} style={{ bottom: `${(t / max) * 100}%` }} />
                ))}
                <div className="absolute inset-0 flex items-end gap-px">
                  {data.map((d) => {
                    const sum = d.own + d.pool;
                    return (
                      <div
                        key={d.day}
                        tabIndex={0}
                        data-tip={`${fmtDay(d.day, { weekday: "short", day: "numeric", month: "long" })}\nToplam: ${sum}\nDanışman linki: ${d.own}\nGenel link (havuz): ${d.pool}`}
                        className="group flex h-full flex-1 cursor-default flex-col items-center justify-end outline-none hover:bg-ink/[0.04] focus-visible:bg-ink/[0.06]"
                      >
                        <div className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(sum / max) * 100}%` }}>
                          {d.own > 0 && <div className="w-full bg-series-1" style={{ flexGrow: d.own, borderRadius: d.pool ? 0 : "4px 4px 0 0" }} />}
                          {d.pool > 0 && <div className="w-full rounded-t-[4px] bg-series-2" style={{ flexGrow: d.pool }} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* Date labels are positioned over their column and never extend past the plot edges
                  (edge labels anchor inward); phones show every other label so they don't collide. */}
              <div className="relative mt-1.5 h-4 text-[11px] text-ink-soft">
                {data.map((d, i) => {
                  if (i % labelEvery !== 0) return null;
                  const n = data.length;
                  const center = ((i + 0.5) / n) * 100;
                  const style =
                    center < 12 ? { left: `${(i / n) * 100}%` }
                    : center > 88 ? { right: `${((n - 1 - i) / n) * 100}%` }
                    : { left: `${center}%`, transform: "translateX(-50%)" };
                  return (
                    <span key={d.day} className={`absolute top-0 whitespace-nowrap ${i % (labelEvery * 2) === 0 ? "" : "hidden sm:inline"}`} style={style}>
                      {fmtDay(d.day, { day: "numeric", month: "short" })}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </ChartTip>
      )}
      {total > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-soft hover:text-ink">Tablo olarak göster</summary>
          <table className="mt-2 w-full max-w-md text-sm tabular-nums">
            <thead className="text-left text-ink-soft">
              <tr><th className="py-1">Gün</th><th className="py-1 text-right">Danışman linki</th><th className="py-1 text-right">Havuz</th><th className="py-1 text-right">Toplam</th></tr>
            </thead>
            <tbody>
              {data.filter((d) => d.own + d.pool > 0).map((d) => (
                <tr key={d.day} className="border-t border-ink/5">
                  <td className="py-1">{fmtDay(d.day, { day: "numeric", month: "short", weekday: "short" })}</td>
                  <td className="py-1 text-right">{d.own}</td>
                  <td className="py-1 text-right">{d.pool}</td>
                  <td className="py-1 text-right font-semibold">{d.own + d.pool}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);

/** Horizontal funnel: page views → registrations → meeting joins → booking clicks. */
export function FunnelChart({ f }: { f: Funnel }) {
  const steps = [
    { label: "Kayıt sayfası açılma", value: f.views, hint: "Danışman ve genel linklerin kayıt formunu açma sayısı" },
    { label: "Kayıt", value: f.regs, hint: "Tamamlanan kayıtlar" },
    { label: "Toplantıya katılan", value: f.joined, hint: "Kişisel/danışman linkiyle toplantıya yönlendirilen kişi" },
    { label: "Randevu linkine giden", value: f.booked, hint: "Seminer sonrası danışman randevu sayfasına giden" },
  ];
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <section className="card space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Dönüşüm hunisi</h2>
        <p className="text-sm text-ink-soft">Linki açandan randevuya kadar her adımda kaç kişi kaldı</p>
      </div>
      <ChartTip>
        <ol className="space-y-3">
          {steps.map((s, i) => {
            const conv = i > 0 ? pct(s.value, steps[i - 1].value) : null;
            return (
              <li key={s.label} tabIndex={0} className="outline-none" data-tip={`${s.label}: ${s.value}\n${s.hint}${conv != null ? `\nÖnceki adıma göre: %${conv}` : ""}`}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-ink-soft">{s.label}</span>
                  <span className="tabular-nums">
                    <b className="text-base text-ink">{s.value.toLocaleString("tr-TR")}</b>
                    {conv != null && <span className="ml-2 text-xs text-ink-soft">%{conv}</span>}
                  </span>
                </div>
                <div className="h-5 rounded-[4px] bg-ink/[0.05]">
                  <div className="h-full rounded-[4px] bg-series-1 transition-[width] duration-700" style={{ width: `${Math.max(s.value ? 1.5 : 0, (s.value / max) * 100)}%`}} />
                </div>
              </li>
            );
          })}
        </ol>
      </ChartTip>
    </section>
  );
}

export type LeaderRow = { id: string; name: string; own: number; pool: number; joins: number; views: number };

/** Consultant leaderboard: stacked horizontal bars own vs pool, sorted by total. */
export function ConsultantLeaderboard({ rows }: { rows: LeaderRow[] }) {
  const sorted = [...rows].sort((a, b) => b.own + b.pool - (a.own + a.pool));
  const max = Math.max(1, ...sorted.map((r) => r.own + r.pool));
  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Danışman sıralaması</h2>
          <p className="text-sm text-ink-soft">Kendi linkinden gelen ve havuzdan atanan kayıtlar</p>
        </div>
        <Legend />
      </div>
      {sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-soft">Henüz danışman yok.</p>
      ) : (
        <ChartTip>
          <ol className="space-y-2.5">
            {sorted.map((r, i) => {
              const total = r.own + r.pool;
              const conv = pct(r.own, r.views);
              return (
                <li
                  key={r.id}
                  tabIndex={0}
                  className="grid grid-cols-[1.5rem_minmax(7rem,11rem)_1fr_3rem] items-center gap-3 rounded-md text-sm outline-none hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]"
                  data-tip={`${r.name}\nToplam kayıt: ${total}\nKendi linki: ${r.own} · Havuz: ${r.pool}\nLink açılma: ${r.views}${conv != null ? ` (dönüşüm %${conv})` : ""}\nToplantıya katılan: ${r.joins}`}
                >
                  <span className="text-right text-xs tabular-nums text-ink-soft">{i + 1}</span>
                  <span className="truncate font-medium">{r.name}</span>
                  <div className="flex h-4 gap-[2px]" style={{ width: `${(total / max) * 100}%` }}>
                    {r.own > 0 && <div className="h-full bg-series-1" style={{ flexGrow: r.own, borderRadius: r.pool ? "0" : "0 4px 4px 0" }} />}
                    {r.pool > 0 && <div className="h-full rounded-r-[4px] bg-series-2" style={{ flexGrow: r.pool }} />}
                  </div>
                  <span className="text-right font-semibold tabular-nums">{total}</span>
                </li>
              );
            })}
          </ol>
        </ChartTip>
      )}
    </section>
  );
}

/** Stat tile with a thin meter for a rate. */
export function RateTile({ label, value, of, note }: { label: string; value: number; of: number; note?: string }) {
  const p = pct(value, of);
  return (
    <div className="card" title={note}>
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-display text-3xl">{p == null ? "–" : `%${p}`}</span>
        <span className="text-xs tabular-nums text-ink-soft">{value.toLocaleString("tr-TR")} / {of.toLocaleString("tr-TR")}</span>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-ink/[0.07]">
        <div className="h-full rounded-full bg-series-1" style={{ width: `${p ?? 0}%` }} />
      </div>
    </div>
  );
}
