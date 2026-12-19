"use client";

import { useActionState, useEffect, useRef } from "react";
import { changePasswordAction, type FormState } from "@/app/admin/actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="card grid grid-cols-1 gap-4 sm:grid-cols-3">
      <h2 className="text-lg font-semibold sm:col-span-3">Admin şifresini değiştir</h2>
      <div>
        <label className="label">Mevcut şifre</label>
        <input className="input" type="password" name="current" autoComplete="current-password" required />
      </div>
      <div>
        <label className="label">Yeni şifre (min. 12)</label>
        <input className="input" type="password" name="next" autoComplete="new-password" minLength={12} required />
      </div>
      <div>
        <label className="label">Yeni şifre tekrar</label>
        <input className="input" type="password" name="confirm" autoComplete="new-password" minLength={12} required />
      </div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Şifreyi değiştir"}</button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
