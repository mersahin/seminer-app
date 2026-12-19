"use client";

import { useActionState, useEffect, useRef } from "react";
import { saveConsultantAction, type FormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";

export type ConsultantValues = {
  id?: string;
  name: string;
  code: string;
  email: string;
  phone: string;
  bookingUrl: string;
  weight: number;
  active: boolean;
};

export function ConsultantForm({ initial }: { initial: ConsultantValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveConsultantAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && !initial.id) ref.current?.reset();
  }, [state, initial.id]);
  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="card grid grid-cols-1 gap-4 sm:grid-cols-2" ref={ref}>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div>
        <label className="label">Ad Soyad *</label>
        <input className="input" name="name" defaultValue={initial.name} required />
      </div>
      <div>
        <label className="label">Link kodu (boşsa isimden)</label>
        <input className="input font-mono" name="code" defaultValue={initial.code} placeholder="ornek: ayse" />
      </div>
      <div>
        <label className="label">E-posta</label>
        <input className="input" type="email" name="email" defaultValue={initial.email} />
        <p className="mt-1 text-xs text-zinc-500">Yeni katılımcı bildirimleri bu adrese gider. Boşsa bildirim gönderilmez.</p>
      </div>
      <div>
        <label className="label">Telefon</label>
        <input className="input" name="phone" defaultValue={initial.phone} />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Randevu linki (Calendly vb., boşsa varsayılan link)</label>
        <input className="input" type="url" name="bookingUrl" defaultValue={initial.bookingUrl} placeholder="https://…" />
      </div>
      <div>
        <label className="label">Havuz ağırlığı (1 = normal, 2 = iki kat)</label>
        <input className="input" type="number" min={1} max={10} name="weight" defaultValue={initial.weight} />
      </div>
      {initial.id && (
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" name="active" defaultChecked={initial.active} /> Aktif
        </label>
      )}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : initial.id ? "Kaydet" : "Danışman ekle"}</button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
