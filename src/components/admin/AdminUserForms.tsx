"use client";

import { useActionState } from "react";
import { createAdminAction, resetAdminPasswordAction, type UserFormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";
import { CopyButton } from "@/components/CopyButton";

function TempPassword({ state }: { state: UserFormState }) {
  if (!state.tempPassword) return null;
  return (
    <div className="mt-3 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm">
      <p>
        <b>{state.forEmail}</b> için geçici şifre (yalnızca şimdi görünür, kişiye güvenli bir yoldan ilet):
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="rounded bg-white px-2 py-1 font-mono text-base">{state.tempPassword}</code>
        <CopyButton value={state.tempPassword} className="btn-secondary py-1 text-xs" />
      </div>
      <p className="mt-2 text-ink-soft">Giriş yaptıktan sonra Ayarlar sayfasından kendi şifresini belirlemeli.</p>
    </div>
  );
}

export function CreateAdminForm() {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createAdminAction, {});
  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="card">
      <h2 className="mb-4 text-lg font-semibold">Yeni admin</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
        <input className="input" name="email" type="email" placeholder="E-posta" required />
        <input className="input" name="name" placeholder="Ad Soyad" />
        <select name="role" className="input">
          <option value="admin">Admin</option>
          <option value="superadmin">Süper admin</option>
        </select>
        <button className="btn" disabled={pending}>{pending ? "…" : "Oluştur"}</button>
      </div>
      {state.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
      <TempPassword state={state} />
    </form>
  );
}

export function ResetPasswordButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(resetAdminPasswordAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-terra hover:underline" disabled={pending}>Şifre sıfırla</button>
      <TempPassword state={state} />
    </form>
  );
}
