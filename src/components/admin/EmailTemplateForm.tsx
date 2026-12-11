"use client";

import { useActionState, useRef } from "react";
import { saveEmailTemplateAction, type FormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";

export type TemplateFields = { subject: string; intro: string; extra: string; button: string };

/**
 * One email kind: subject, text, extra paragraph, button. Shows the current text (own or built-in);
 * "Varsayılana dön" puts the built-in text back, "Test gönder" mails the text in the form to the admin.
 */
export function EmailTemplateForm(props: {
  kind: string;
  locale: string;
  label: string;
  when: string;
  current: TemplateFields;
  defaults: TemplateFields;
  customized: boolean;
  hasExtra: boolean;
  previewHref: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveEmailTemplateAction, {});
  const ref = useRef<HTMLFormElement>(null);
  const resetFields = () => {
    const f = ref.current;
    if (!f) return;
    for (const k of ["subject", "intro", "extra", "button"] as const) {
      const el = f.elements.namedItem(k) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el) el.value = props.defaults[k];
    }
  };
  return (
    <form ref={ref} action={action} onSubmit={keepValuesOnSubmit(action)} className="card space-y-3" id={`tpl-${props.kind}`}>
      <input type="hidden" name="kind" value={props.kind} />
      <input type="hidden" name="locale" value={props.locale} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{props.label}</h2>
        <span className="text-xs text-zinc-500">{props.when}</span>
        {props.customized && <span className="rounded bg-gold/20 px-2 py-0.5 text-xs font-semibold">Düzenlenmiş</span>}
      </div>
      <div>
        <label className="label">Konu</label>
        <input className="input" name="subject" defaultValue={props.current.subject} maxLength={200} />
      </div>
      <div>
        <label className="label">Metin (boş satır = yeni paragraf)</label>
        <textarea className="input" name="intro" rows={4} defaultValue={props.current.intro} />
      </div>
      <div>
        <label className="label">Ek paragraf {props.hasExtra ? "(tek “-” yazarsanız gösterilmez)" : "(isteğe bağlı)"}</label>
        <textarea className="input" name="extra" rows={3} defaultValue={props.current.extra} />
      </div>
      <div>
        <label className="label">Buton yazısı</label>
        <input className="input" name="button" defaultValue={props.current.button} maxLength={200} />
      </div>
      <p className="text-xs text-zinc-500">
        Yer tutucular: <code>{"{title}"}</code> seminer adı, <code>{"{name}"}</code> kişinin adı, <code>{"{date}"}</code> tarih ve saat. Selamlama, tarih
        kutusu, kişisel link, takvim dosyası ve Impressum/Datenschutz satırı otomatik eklenir. Boş bırakılan alan varsayılan metni kullanır.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" name="intent" value="save" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
        <button className="btn-secondary" name="intent" value="test" disabled={pending} title="Formdaki metinle size bir test e-postası gönderir (kaydetmez)">
          Bana test gönder
        </button>
        <a className="btn-secondary" href={props.previewHref} target="_blank" rel="noopener">Kayıtlı hali önizle ↗</a>
        {props.customized && (
          <button className="btn-secondary" name="intent" value="reset" disabled={pending} onClick={resetFields}>
            Varsayılana dön
          </button>
        )}
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
