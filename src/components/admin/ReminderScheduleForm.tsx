"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveReminderScheduleAction, type FormState } from "@/app/admin/actions";
import { beforeLabel, MAX_STEPS, type ReminderStep } from "@/lib/reminders";
import { keepValuesOnSubmit } from "./keepValues";

type Unit = "min" | "hour" | "day";
const FACTOR: Record<Unit, number> = { min: 1, hour: 60, day: 1440 };
type Row = { kind: string; amount: string; unit: Unit };

function toRow(s: ReminderStep): Row {
  const unit: Unit = s.beforeMin % 1440 === 0 ? "day" : s.beforeMin % 60 === 0 ? "hour" : "min";
  return { kind: s.kind, amount: String(s.beforeMin / FACTOR[unit]), unit };
}
const minutes = (r: Row) => Math.round(Number(r.amount.replace(",", ".")) * FACTOR[r.unit]);
const newKind = () => `reminder_x${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;

/**
 * Automatic reminders before the seminar: when each goes out, add / remove steps, link to each email's template.
 * Default schedule (all seminars) or one seminar's own schedule.
 */
export function ReminderScheduleForm(p: {
  scope: "tenant" | "seminar";
  seminarId?: string;
  steps: ReminderStep[];
  /** Seminar scope: true when the seminar has its own schedule. */
  own?: boolean;
  defaultSteps: ReminderStep[];
  /** Link prefix to a step's email template; the kind is appended, e.g. "/admin/emails/edit?lang=tr&kind=". */
  templateHrefBase: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveReminderScheduleAction, {});
  const [rows, setRows] = useState<Row[]>(p.steps.map(toRow));
  const [own, setOwn] = useState(p.scope === "tenant" || !!p.own);
  const editable = p.scope === "tenant" || own;
  const shown = editable ? rows : p.defaultSteps.map(toRow);
  const valid = rows.every((r) => Number.isFinite(minutes(r)) && minutes(r) >= 5 && minutes(r) <= 43200);
  const sorted = [...shown].sort((a, b) => minutes(b) - minutes(a));
  const steps = rows.map((r) => ({ kind: r.kind, beforeMin: minutes(r) }));

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="card space-y-3" data-testid="reminder-schedule">
      <input type="hidden" name="scope" value={p.scope} />
      {p.seminarId && <input type="hidden" name="seminarId" value={p.seminarId} />}
      <input type="hidden" name="steps" value={JSON.stringify(steps)} />
      <input type="hidden" name="own" value={own ? "on" : ""} />
      <div>
        <h2 className="text-lg font-semibold">Hatırlatma takvimi</h2>
        <p className="text-sm text-ink-soft">
          Seminerden önce otomatik giden hatırlatmalar. Her biri ayrı bir e-postadır; metnini &quot;Şablon&quot; ile düzenlersiniz.
          {p.scope === "tenant" ? " Bu takvim, kendi takvimi olmayan tüm seminerlerde kullanılır." : ""}
        </p>
      </div>
      {p.scope === "seminar" && (
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={!own} onChange={() => setOwn(false)} /> Varsayılan takvimi kullan
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="mode"
              checked={own}
              onChange={() => {
                if (!own && !p.own) setRows(p.defaultSteps.map(toRow));
                setOwn(true);
              }}
            />{" "}
            Bu seminere özel takvim
          </label>
        </div>
      )}
      <ul className="divide-y divide-ink/5 rounded-lg border border-ink/10">
        {(editable ? rows : shown).length === 0 && <li className="p-3 text-sm text-zinc-500">Hiç hatırlatma yok: yalnızca kayıt onayı gider.</li>}
        {(editable ? rows : sorted).map((r, i) => (
          <li key={r.kind} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="w-28 font-semibold">{i + 1}. hatırlatma</span>
            {editable ? (
              <>
                <input
                  className="input !w-20 py-1"
                  type="number"
                  min={1}
                  step="any"
                  aria-label="Süre"
                  value={r.amount}
                  onChange={(e) => setRows(rows.map((x) => (x.kind === r.kind ? { ...x, amount: e.target.value } : x)))}
                />
                <select
                  className="input !w-28 py-1"
                  aria-label="Birim"
                  value={r.unit}
                  onChange={(e) => setRows(rows.map((x) => (x.kind === r.kind ? { ...x, unit: e.target.value as Unit } : x)))}
                >
                  <option value="min">dakika</option>
                  <option value="hour">saat</option>
                  <option value="day">gün</option>
                </select>
                <span>önce</span>
              </>
            ) : (
              <span>{beforeLabel(minutes(r))}</span>
            )}
            <span className="ml-auto flex gap-2">
              <Link className="btn-secondary px-3 py-1 text-xs" href={p.templateHrefBase + r.kind}>Şablon</Link>
              {editable && (
                <button type="button" className="btn-secondary px-3 py-1 text-xs" aria-label={`${i + 1}. hatırlatmayı kaldır`} onClick={() => setRows(rows.filter((x) => x.kind !== r.kind))}>
                  Kaldır
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {editable && (
        <button
          type="button"
          className="btn-secondary text-sm"
          disabled={rows.length >= MAX_STEPS}
          onClick={() => setRows([...rows, { kind: newKind(), amount: "2", unit: "day" }])}
        >
          + Hatırlatma ekle
        </button>
      )}
      {!valid && <p className="text-sm text-red-600">Her süre en az 5 dakika, en çok 30 gün olmalı.</p>}
      <p className="text-xs text-zinc-500">
        Bir hatırlatmanın zamanından sonra kayıt olan kişi o hatırlatmayı almaz (onay e-postası yeterli). Kayıt onayı, &quot;Başlıyoruz&quot;, &quot;Sizi
        bekliyoruz&quot; ve &quot;Sizi göremedik&quot; e-postaları bu listenin dışında; zamanları seminer ayarlarında.
      </p>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending || !valid}>{pending ? "Kaydediliyor…" : "Takvimi kaydet"}</button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
