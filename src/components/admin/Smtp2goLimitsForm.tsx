"use client";

import { useActionState } from "react";
import { saveSmtp2goLimitsAction, type FormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";

/** SMTP2GO plan limits (0 = no limit). Inputs keep what was typed if saving fails. */
export function Smtp2goLimitsForm({ monthlyLimit, dailyLimit }: { monthlyLimit: number; dailyLimit: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSmtp2goLimitsAction, {});
  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="grid grid-cols-1 gap-4 sm:grid-cols-3" data-testid="smtp2go-limits-form">
      <div>
        <label className="label" htmlFor="smtp2go-monthly">Aylık limit (e-posta)</label>
        <input id="smtp2go-monthly" className="input" name="monthlyLimit" inputMode="numeric" defaultValue={String(monthlyLimit)} required />
      </div>
      <div>
        <label className="label" htmlFor="smtp2go-daily">Günlük limit (0 = yok)</label>
        <input id="smtp2go-daily" className="input" name="dailyLimit" inputMode="numeric" defaultValue={String(dailyLimit)} required />
      </div>
      <div className="flex items-end gap-3">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Limitleri kaydet"}</button>
      </div>
      {(state.error || state.ok) && (
        <p className={`text-sm sm:col-span-3 ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}
