"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "@/app/admin/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});

  if (state.need2fa) {
    return (
      <form action={action} className="card space-y-4">
        <input type="hidden" name="step" value="2fa" />
        <input type="hidden" name="email" value={state.email ?? ""} />
        <p className="text-sm text-ink-soft">
          <strong className="text-ink">{state.email}</strong> için iki adımlı doğrulama açık. Doğrulama uygulamasındaki 6 haneli kodu girin.
        </p>
        <div>
          <label className="label" htmlFor="code">Doğrulama kodu</label>
          <input
            className="input text-center font-mono text-lg tracking-[0.3em]"
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={20}
            placeholder="123456"
          />
          <p className="mt-1 text-xs text-ink-soft">Telefonunuz yanınızda değilse kurtarma kodlarınızdan birini (ör. k7mq-x3pa-2hrt) girebilirsiniz.</p>
        </div>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        <button className="btn w-full" disabled={pending}>{pending ? "Kontrol ediliyor…" : "Doğrula ve giriş yap"}</button>
        <a href="/admin/login" className="block text-center text-sm text-ink-soft underline">Başka hesapla giriş</a>
      </form>
    );
  }

  return (
    <form action={action} className="card space-y-4">
      <div>
        <label className="label" htmlFor="email">E-posta</label>
        <input className="input" id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email} />
      </div>
      <div>
        <label className="label" htmlFor="password">Şifre</label>
        <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? "Giriş yapılıyor…" : "Giriş yap"}</button>
    </form>
  );
}
