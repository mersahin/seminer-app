"use client";

import { useActionState, useState } from "react";
import { savePreferencesAction, type PreferencesState } from "@/app/actions/preferences";
import { keepValuesOnSubmit } from "./admin/keepValues";
import { ALL, EMAIL_CATEGORIES, type EmailCategory } from "@/lib/unsubscribe";

const TXT = {
  tr: {
    title: "E-posta tercihleri",
    hello: (n: string) => `Merhaba ${n},`,
    intro: "Hangi e-postaları almak istediğinizi seçin. Seçiminiz bu adrese giden tüm seminer e-postaları için geçerlidir.",
    focus: (c: string) => `"${c}" e-postalarını artık almamak için işareti kaldırdık. Onaylamak için "Kaydet"e basın.`,
    save: "Kaydet",
    all: "Tüm e-postalardan çık",
    resub: "Yeniden e-posta almak istiyorum",
    saved: "Kaydedildi. Tercihiniz hemen geçerli.",
    allDone: "Artık bizden e-posta almayacaksınız. Yeni bir seminere kayıt olursanız, o seminerin e-postaları yeniden gönderilir.",
    note: "Kayıt onayı (yalnızca yeni bir kayıtta) her zaman gönderilir.",
    error: "Link geçersiz. Lütfen e-postadaki linki yeniden açın.",
    saving: "Kaydediliyor…",
  },
  de: {
    title: "E-Mail-Einstellungen",
    hello: (n: string) => `Hallo ${n},`,
    intro: "Wählen Sie, welche E-Mails Sie erhalten möchten. Die Auswahl gilt für alle Seminar-E-Mails an diese Adresse.",
    focus: (c: string) => `Wir haben „${c}“ abgewählt. Bitte mit „Speichern“ bestätigen.`,
    save: "Speichern",
    all: "Von allen E-Mails abmelden",
    resub: "Wieder E-Mails erhalten",
    saved: "Gespeichert. Die Auswahl gilt ab sofort.",
    allDone: "Sie erhalten keine E-Mails mehr von uns. Bei einer neuen Seminaranmeldung erhalten Sie wieder die E-Mails zu diesem Seminar.",
    note: "Die Anmeldebestätigung (nur bei einer neuen Anmeldung) wird immer gesendet.",
    error: "Ungültiger Link. Bitte öffnen Sie den Link aus der E-Mail erneut.",
    saving: "Wird gespeichert…",
  },
};

export function PreferencesForm(p: { token: string; locale: "tr" | "de"; name: string; unsubscribed: string[]; focus: EmailCategory | null }) {
  const x = TXT[p.locale];
  const [state, action, pending] = useActionState<PreferencesState, FormData>(savePreferencesAction, {});
  const current = state.unsubscribed ?? p.unsubscribed;
  const isAll = current.includes(ALL);
  const initialKeep = (c: string) => !isAll && !current.includes(c) && !(c === p.focus && !state.ok);
  const [keep, setKeep] = useState<Record<string, boolean>>(() => Object.fromEntries(EMAIL_CATEGORIES.map((c) => [c.key, initialKeep(c.key)])));
  const focusLabel = p.focus ? EMAIL_CATEGORIES.find((c) => c.key === p.focus)![p.locale] : null;

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="card space-y-4" data-testid="preferences">
      <input type="hidden" name="token" value={p.token} />
      <h1 className="text-2xl font-bold">{x.title}</h1>
      <p>{x.hello(p.name)}</p>
      {isAll ? (
        <p className="rounded-lg bg-zinc-100 p-3 text-sm" role="status">{x.allDone}</p>
      ) : (
        <>
          <p className="text-sm text-ink-soft">{x.intro}</p>
          {focusLabel && !state.ok && <p className="rounded-lg bg-gold/20 p-3 text-sm">{x.focus(focusLabel)}</p>}
          <div className="space-y-2">
            {EMAIL_CATEGORIES.map((c) => (
              <label key={c.key} className="flex items-start gap-3 rounded-lg border border-ink/10 p-3">
                <input
                  type="checkbox"
                  name="keep"
                  value={c.key}
                  checked={!!keep[c.key]}
                  onChange={(e) => setKeep({ ...keep, [c.key]: e.target.checked })}
                  className="mt-1"
                />
                <span>
                  <b>{c[p.locale]}</b>
                  <span className="block text-sm text-ink-soft">{p.locale === "de" ? c.deHint : c.trHint}</span>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {isAll ? (
          <button className="btn" name="intent" value="resubscribe" disabled={pending} onClick={() => setKeep(Object.fromEntries(EMAIL_CATEGORIES.map((c) => [c.key, true])))}>
            {pending ? x.saving : x.resub}
          </button>
        ) : (
          <>
            <button className="btn" name="intent" value="save" disabled={pending}>{pending ? x.saving : x.save}</button>
            <button className="btn-secondary" name="intent" value="all" disabled={pending}>{x.all}</button>
          </>
        )}
      </div>
      {state.ok && !isAll && <p className="text-sm text-green-700" role="status">{x.saved}</p>}
      {state.error && <p className="text-sm text-red-600">{x.error}</p>}
      <p className="text-xs text-zinc-500">{x.note}</p>
    </form>
  );
}
