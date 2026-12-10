"use client";

import { useEffect, useRef, useState } from "react";

/** "YYYY-MM-DDTHH:mm" (datetime-local) helpers, done in UTC so the browser's own zone never shifts the day. */
const pad = (n: number) => String(n).padStart(2, "0");
const parse = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : null;
};
const format = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
const today = (hour = 20) => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), hour, 0));
};

const DATE_CHIPS: { label: string; apply: (d: Date | null) => Date }[] = [
  { label: "Bugün", apply: (d) => withDay(d, today()) },
  { label: "Yarın", apply: (d) => withDay(d, addDays(today(), 1)) },
  { label: "−1 gün", apply: (d) => addDays(d ?? today(), -1) },
  { label: "+1 gün", apply: (d) => addDays(d ?? today(), 1) },
  { label: "Haftaya (+7)", apply: (d) => addDays(d ?? today(), 7) },
  { label: "+14 gün", apply: (d) => addDays(d ?? today(), 14) },
  { label: "+1 ay", apply: (d) => addMonths(d ?? today(), 1) },
];
const TIME_CHIPS: { label: string; h: number; m?: number }[] = [
  { label: "Sabah 10:00", h: 10 },
  { label: "Öğle 13:00", h: 13 },
  { label: "Akşam 19:00", h: 19 },
  { label: "Akşam 20:00", h: 20 },
  { label: "21:00", h: 21 },
];

function addDays(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}
function addMonths(d: Date, n: number) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + n);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}
/** Keep the chosen time, change only the day (time defaults to 20:00 when nothing is set yet). */
function withDay(current: Date | null, day: Date) {
  const r = new Date(day);
  r.setUTCHours(current ? current.getUTCHours() : 20, current ? current.getUTCMinutes() : 0);
  return r;
}

const nice = (d: Date | null) =>
  d
    ? new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(d)
    : "";

/** Start date/time input with one-click shortcuts (DMN 10 Dec: "seçimler çok kolay olsun"). */
export function QuickDateTime({ name, defaultValue }: { name: string; defaultValue: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  // The form's draft restore writes into the input directly: mirror it into the preview.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => setValue(el.value);
    const t = setTimeout(sync, 50);
    el.addEventListener("input", sync);
    el.addEventListener("change", sync);
    return () => {
      clearTimeout(t);
      el.removeEventListener("input", sync);
      el.removeEventListener("change", sync);
    };
  }, []);

  const set = (d: Date) => {
    const el = ref.current;
    if (!el) return;
    el.value = format(d);
    el.dispatchEvent(new Event("input", { bubbles: true })); // keeps the draft + preview in sync
  };
  const current = parse(value);
  const chip = "rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-700 hover:border-terra hover:text-terra";

  return (
    <div className="space-y-2">
      <input ref={ref} className="input" type="datetime-local" name={name} defaultValue={defaultValue} required />
      <div className="flex flex-wrap gap-1.5" aria-label="Hızlı tarih seçimi">
        {DATE_CHIPS.map((c) => (
          <button key={c.label} type="button" className={chip} onClick={() => set(c.apply(parse(ref.current?.value ?? "")))}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Hızlı saat seçimi">
        {TIME_CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            className={chip}
            onClick={() => {
              const d = parse(ref.current?.value ?? "") ?? today(c.h);
              d.setUTCHours(c.h, c.m ?? 0);
              set(d);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>
      {current && <p className="text-sm text-zinc-600">{nice(current)}</p>}
    </div>
  );
}
