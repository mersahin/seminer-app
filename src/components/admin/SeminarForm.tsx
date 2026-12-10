"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { DraftBanner, useFormDraft } from "@/components/formDraft";
import { saveSeminarAction, type FormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";
import type { FormField } from "@/db/schema";

export type SeminarFormValues = {
  id?: string;
  title: string;
  slug: string;
  description: string;
  locale: string;
  timezone: string;
  startsAtLocal: string;
  durationMinutes: number;
  meetingUrl: string;
  meetingOpensBeforeMin: number;
  bookingSwitchAfterMin: number;
  defaultBookingUrl: string;
  distributionMode: "auto" | "manual";
  poolFallbackUrl: string;
  whatsappChannelUrl: string;
  waitingEmailAfterMin: number | null;
  missedEmailEnabled: boolean;
  ogImageUrl: string;
  listed: boolean;
  askPhone: boolean;
  phoneRequired: boolean;
  formFields: FormField[];
  status: string;
};

const TYPES: { v: FormField["type"]; l: string }[] = [
  { v: "text", l: "Kısa metin" },
  { v: "textarea", l: "Uzun metin" },
  { v: "tel", l: "Telefon" },
  { v: "number", l: "Sayı" },
  { v: "select", l: "Seçim listesi" },
  { v: "checkbox", l: "Onay kutusu" },
];

export function SeminarForm({ initial, draftKey }: { initial: SeminarFormValues; draftKey?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSeminarAction, {});
  const [fields, setFields] = useState<FormField[]>(initial.formFields);
  const ref = useRef<HTMLFormElement>(null);
  const key = draftKey ?? `seminar:${initial.id ?? "new"}`;
  const { restored, discard } = useFormDraft(ref, key);
  useEffect(() => {
    const ff = restored?.formFields?.[0];
    if (ff) {
      try {
        setFields(JSON.parse(ff) as FormField[]);
      } catch {}
    }
  }, [restored]);
  useEffect(() => {
    if (state.error) ref.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state]);
  const update = (i: number, patch: Partial<FormField>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  return (
    <form ref={ref} action={action} onSubmit={keepValuesOnSubmit(action)} className="space-y-6">
      <DraftBanner show={!!restored} onDiscard={discard} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="draftKey" value={key} />
      <input type="hidden" name="formFields" value={JSON.stringify(fields)} />

      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Genel</h2>
        <div className="sm:col-span-2">
          <label className="label">Başlık *</label>
          <input className="input" name="title" defaultValue={initial.title} required />
        </div>
        <div>
          <label className="label">Slug (linkte görünür)</label>
          <input className="input font-mono" name="slug" defaultValue={initial.slug} placeholder="otomatik" />
        </div>
        <div>
          <label className="label">Durum</label>
          <select className="input" name="status" defaultValue={initial.status}>
            <option value="draft">Taslak (linkler kapalı)</option>
            <option value="published">Yayında</option>
            <option value="archived">Arşiv</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Açıklama</label>
          <textarea className="input" name="description" rows={4} defaultValue={initial.description} />
        </div>
        <div>
          <label className="label">Sayfa dili</label>
          <select className="input" name="locale" defaultValue={initial.locale}>
            <option value="tr">Türkçe</option>
            <option value="de">Deutsch</option>
          </select>
        </div>
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Zaman ve yönlendirme</h2>
        <div>
          <label className="label">Başlangıç (seminer saat diliminde) *</label>
          <input className="input" type="datetime-local" name="startsAt" defaultValue={initial.startsAtLocal} required />
        </div>
        <div>
          <label className="label">Saat dilimi</label>
          <input className="input" name="timezone" defaultValue={initial.timezone} list="tzs" />
          <datalist id="tzs">
            <option value="Europe/Berlin" />
            <option value="Europe/Istanbul" />
            <option value="Europe/Vienna" />
            <option value="Europe/Zurich" />
            <option value="Europe/London" />
          </datalist>
        </div>
        <div>
          <label className="label">Süre (dk)</label>
          <input className="input" type="number" name="durationMinutes" min={10} defaultValue={initial.durationMinutes} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Toplantı linki (Zoom / Teams / Meet)</label>
          <input className="input" type="url" name="meetingUrl" defaultValue={initial.meetingUrl} placeholder="https://…" />
          <p className="mt-1 text-xs text-zinc-500">Katılımcılara asla doğrudan gösterilmez; kişisel linkler zamanı gelince buraya yönlenir.</p>
        </div>
        <div>
          <label className="label">Toplantıya yönlendirme: başlangıçtan kaç dk önce</label>
          <input className="input" type="number" name="meetingOpensBeforeMin" min={0} defaultValue={initial.meetingOpensBeforeMin} />
        </div>
        <div>
          <label className="label">Randevu linkine geçiş: başlangıçtan kaç dk sonra</label>
          <input className="input" type="number" name="bookingSwitchAfterMin" min={0} defaultValue={initial.bookingSwitchAfterMin} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Bu seminer için varsayılan randevu linki (boşsa genel ayar)</label>
          <input className="input" type="url" name="defaultBookingUrl" defaultValue={initial.defaultBookingUrl} placeholder="https://…" />
        </div>
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Havuz dağıtımı</h2>
        <p className="text-sm text-ink-soft sm:col-span-2">Genel linkten (danışman kodu olmadan) gelen kayıtlar ne olsun? Danışman linkinden gelenler her durumda o danışmana yazılır.</p>
        <div className="sm:col-span-2 grid gap-2 sm:grid-cols-2">
          <label className="flex items-start gap-3 rounded-lg border border-ink/10 p-3">
            <input type="radio" name="distributionMode" value="auto" defaultChecked={initial.distributionMode !== "manual"} className="mt-1" />
            <span>
              <span className="font-semibold">Otomatik (adil dağıtım)</span>
              <span className="block text-sm text-ink-soft">Havuzdaki danışmanlara yük ve limit dikkate alınarak anında dağıtılır.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-lg border border-ink/10 p-3">
            <input type="radio" name="distributionMode" value="manual" defaultChecked={initial.distributionMode === "manual"} className="mt-1" />
            <span>
              <span className="font-semibold">Manuel</span>
              <span className="block text-sm text-ink-soft">Kayıtlar atanmamış kalır; seminer sayfasında seçip istediğin danışmana toplu atarsın.</span>
            </span>
          </label>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Danışmanı olmayanların randevu linki (ör. koordinatörün WhatsApp linki)</label>
          <input className="input" type="url" name="poolFallbackUrl" defaultValue={initial.poolFallbackUrl} placeholder="https://wa.me/49…" />
          <p className="mt-1 text-xs text-zinc-500">Atanmamış kayıtlılar ve genel link, randevu aşamasında buraya yönlenir. Boşsa yukarıdaki varsayılan randevu linki kullanılır.</p>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Katılmayanlara e-posta</h2>
        <p className="text-sm text-ink-soft">Kayıtlı olup toplantıya girmeyenlere (kişisel linkine o anda tıklamayanlara) otomatik gider.</p>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input type="checkbox" name="waitingEmailOn" defaultChecked={initial.waitingEmailAfterMin != null} />
          <span className="font-semibold">&quot;Sizi bekliyoruz&quot;</span> e-postası, başlangıçtan
          <input className="input py-1" style={{ width: "5rem" }} type="number" name="waitingEmailAfterMin" min={1} max={120} defaultValue={initial.waitingEmailAfterMin ?? 10} />
          dk sonra (katılma linkiyle)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="missedEmailEnabled" defaultChecked={initial.missedEmailEnabled} />
          <span><span className="font-semibold">&quot;Sizi göremedik&quot;</span> e-postası seminer bitince (ücretsiz randevu linkiyle)</span>
        </label>
      </section>

      <section className="card space-y-2">
        <h2 className="text-lg font-semibold">WhatsApp kanalı</h2>
        <p className="text-sm text-ink-soft">Doluysa onay e-postasında &quot;WhatsApp kanalına katıl&quot; kutusu görünür.</p>
        <input className="input" type="url" name="whatsappChannelUrl" defaultValue={initial.whatsappChannelUrl} placeholder="https://whatsapp.com/channel/…" />
      </section>

      <section className="card space-y-2">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="listed" defaultChecked={initial.listed} className="mt-1" />
          <span>
            <span className="font-semibold">Ana sayfada duyur</span>
            <span className="block text-sm text-ink-soft">İşaretlersen seminer, tarihi ve geri sayımıyla ana sayfada görünür. İşaretli değilse yalnızca linki olanlar kayıt olabilir; tarih herkese açık listelenmez.</span>
          </span>
        </label>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Paylaşım önizlemesi (WhatsApp, Instagram, Facebook)</h2>
        <p className="text-sm text-ink-soft">Boş bırakırsan başlık ve tarihle otomatik markalı bir görsel üretilir. Kendi görselin için 1200×630 bir resmin linkini gir.</p>
        <input className="input" type="url" name="ogImageUrl" defaultValue={initial.ogImageUrl} placeholder="https://…/gorsel.jpg" />
        {initial.id && initial.slug && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/s/${initial.slug}/opengraph-image`} alt="Önizleme" className="w-full max-w-md rounded-xl border border-ink/10" />
        )}
      </section>

      <section className="card space-y-4">
        <h2 className="text-lg font-semibold">Kayıt formu</h2>
        <p className="text-sm text-zinc-600">Ad, soyad, e-posta ve gizlilik onayı her zaman vardır.</p>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="askPhone" defaultChecked={initial.askPhone} /> Telefon sor</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="phoneRequired" defaultChecked={initial.phoneRequired} /> Telefon zorunlu</label>
        </div>
        {fields.map((f, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-zinc-200 p-3 sm:grid-cols-[2fr_1fr_auto_auto]">
            <input className="input" placeholder="Soru / alan adı" value={f.label} onChange={(e) => update(i, { label: e.target.value })} />
            <select className="input" value={f.type} onChange={(e) => update(i, { type: e.target.value as FormField["type"] })}>
              {TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} /> Zorunlu</label>
            <button type="button" className="text-sm text-red-600" onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}>Sil</button>
            {f.type === "select" && (
              <input
                className="input sm:col-span-4"
                placeholder="Seçenekler, virgülle: Evet, Hayır, Belki"
                value={(f.options ?? []).join(", ")}
                onChange={(e) => update(i, { options: e.target.value.split(",") })}
              />
            )}
          </div>
        ))}
        <button type="button" className="btn-secondary" onClick={() => setFields((fs) => [...fs, { key: "", label: "", type: "text", required: false }])}>
          + Alan ekle
        </button>
      </section>

      {state.error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
    </form>
  );
}
