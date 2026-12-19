"use client";

import { useActionState, useState } from "react";
import {
  confirmTwoFactorAction,
  disableTwoFactorAction,
  regenerateRecoveryCodesAction,
  startTwoFactorAction,
  type TwoFactorState,
} from "@/app/admin/actions";

const codeInput = "input text-center font-mono tracking-[0.25em]";

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  return (
    <div className="space-y-2 rounded-lg border border-gold/60 bg-gold/10 p-4" data-testid="recovery-codes">
      <p className="text-sm font-semibold">Kurtarma kodlarınız (sadece şimdi gösteriliyor)</p>
      <p className="text-sm text-ink-soft">
        Telefonunuzu kaybederseniz bu kodlardan biriyle giriş yapabilirsiniz. Her kod bir kez çalışır. Şifre yöneticinize kaydedin veya yazdırın.
      </p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm sm:grid-cols-5">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}
        >
          {copied ? "Kopyalandı ✓" : "Kodları kopyala"}
        </button>
        <a className="btn-secondary" download="kurtarma-kodlari.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text + "\n")}`}>
          İndir (.txt)
        </a>
      </div>
    </div>
  );
}

function Msg({ s }: { s: TwoFactorState }) {
  return (
    <>
      {s.error && <p className="text-sm text-red-600" role="alert">{s.error}</p>}
      {s.ok && <p className="text-sm text-green-700">{s.ok}</p>}
    </>
  );
}

function Setup({ confirm, confirmAction, confirming }: { confirm: TwoFactorState; confirmAction: (f: FormData) => void; confirming: boolean }) {
  const [start, startAction, starting] = useActionState<TwoFactorState, FormData>(startTwoFactorAction, {});

  if (start.setup) {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-[180px_1fr]">
        <div
          className="w-[180px] rounded-lg border border-zinc-200 bg-white p-1 [&>svg]:h-auto [&>svg]:w-full"
          aria-label="QR kodu"
          data-testid="totp-qr"
          dangerouslySetInnerHTML={{ __html: start.setup.qr }}
        />
        <div className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Telefonunuzda bir doğrulama uygulaması açın (Google Authenticator, Microsoft Authenticator, 1Password, Apple Parolalar…).</li>
            <li>QR kodunu okutun. Okutamıyorsanız bu anahtarı elle girin:</li>
          </ol>
          <code className="block break-all rounded bg-zinc-100 px-2 py-1 font-mono text-xs" data-testid="totp-secret">
            {start.setup.secret.replace(/(.{4})/g, "$1 ").trim()}
          </code>
          <form action={confirmAction} className="space-y-2">
            <label className="label" htmlFor="totp-confirm">3. Uygulamanın gösterdiği 6 haneli kod</label>
            <div className="flex flex-wrap items-center gap-2">
              <input id="totp-confirm" name="code" className={codeInput} style={{ maxWidth: "10rem" }} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required placeholder="123456" />
              <button className="btn" disabled={confirming}>{confirming ? "Kontrol ediliyor…" : "Doğrula ve aç"}</button>
            </div>
            <Msg s={confirm} />
          </form>
        </div>
      </div>
    );
  }

  return (
    <form action={startAction} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="totp-start-pw">Şifreniz</label>
        <input id="totp-start-pw" className="input" type="password" name="password" autoComplete="current-password" required />
      </div>
      <button className="btn" disabled={starting}>{starting ? "Hazırlanıyor…" : "İki adımlı doğrulamayı aç"}</button>
      <div className="w-full"><Msg s={start} /></div>
    </form>
  );
}

function Manage({ recoveryLeft }: { recoveryLeft: number }) {
  const [regen, regenAction, regenerating] = useActionState<TwoFactorState, FormData>(regenerateRecoveryCodesAction, {});
  const [off, offAction, disabling] = useActionState<TwoFactorState, FormData>(disableTwoFactorAction, {});
  if (off.ok) return <Msg s={off} />;
  return (
    <div className="space-y-5">
      <p className={`text-sm ${recoveryLeft <= 3 ? "font-semibold text-red-700" : "text-ink-soft"}`}>
        Kullanılmamış kurtarma kodu: {regen.recoveryCodes ? regen.recoveryCodes.length : recoveryLeft}
        {!regen.recoveryCodes && recoveryLeft <= 3 && " – yeni kodlar oluşturun."}
      </p>
      {regen.recoveryCodes ? (
        <div className="space-y-2">
          <Msg s={regen} />
          <RecoveryCodes codes={regen.recoveryCodes} />
        </div>
      ) : (
        <form action={regenAction} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="totp-regen">Uygulamadaki kod</label>
            <input id="totp-regen" name="code" className={codeInput} style={{ maxWidth: "10rem" }} inputMode="numeric" autoComplete="one-time-code" required placeholder="123456" />
          </div>
          <button className="btn-secondary" disabled={regenerating}>{regenerating ? "…" : "Yeni kurtarma kodları oluştur"}</button>
          <div className="w-full"><Msg s={regen} /></div>
        </form>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-soft">İki adımlı doğrulamayı kapat</summary>
        <form action={offAction} className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="totp-off-pw">Şifreniz</label>
            <input id="totp-off-pw" className="input" type="password" name="password" autoComplete="current-password" required />
          </div>
          <div>
            <label className="label" htmlFor="totp-off-code">Kod veya kurtarma kodu</label>
            <input id="totp-off-code" name="code" className="input font-mono" style={{ maxWidth: "12rem" }} autoComplete="one-time-code" required />
          </div>
          <button className="btn-secondary text-red-700" disabled={disabling}>{disabling ? "…" : "Kapat"}</button>
          <div className="w-full"><Msg s={off} /></div>
        </form>
      </details>
    </div>
  );
}

export function TwoFactorCard({ enabledAt, recoveryLeft, lowWarning }: { enabledAt: string | null; recoveryLeft: number; lowWarning: boolean }) {
  // Lives here, not in Setup: enabling re-renders the page with 2FA on, and the codes must stay on screen.
  const [confirm, confirmAction, confirming] = useActionState<TwoFactorState, FormData>(confirmTwoFactorAction, {});
  return (
    <section className="card space-y-4" id="iki-adim">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">İki adımlı doğrulama (2FA)</h2>
        {enabledAt ? (
          <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">Açık · {enabledAt}</span>
        ) : (
          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">Kapalı</span>
        )}
      </div>
      <p className="text-sm text-ink-soft">
        Açıkken girişte şifreden sonra telefonunuzdaki doğrulama uygulamasının ürettiği 6 haneli kod da istenir. Şifreniz ele geçse bile hesabınıza
        kimse giremez. Sadece sizin hesabınız için geçerlidir.
      </p>
      {lowWarning && enabledAt && (
        <p className="rounded bg-red-50 p-3 text-sm text-red-800">Kurtarma kodu ile giriş yaptınız ve az kodunuz kaldı. Lütfen yeni kurtarma kodları oluşturun.</p>
      )}
      {confirm.recoveryCodes ? (
        <div className="space-y-3">
          <Msg s={confirm} />
          <RecoveryCodes codes={confirm.recoveryCodes} />
        </div>
      ) : enabledAt ? (
        <Manage recoveryLeft={recoveryLeft} />
      ) : (
        <Setup confirm={confirm} confirmAction={confirmAction} confirming={confirming} />
      )}
    </section>
  );
}
