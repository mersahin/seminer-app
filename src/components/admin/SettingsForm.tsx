"use client";

import { useActionState } from "react";
import { saveSettingsAction, type FormState } from "@/app/admin/actions";
import { keepValuesOnSubmit } from "./keepValues";

export type SettingsValues = Record<
  "name" | "defaultBookingUrl" | "whatsappChannelUrl" | "afterRedirect" | "contactTeam" | "erstinformation" | "senderName" | "senderEmail" | "replyToEmail" | "inboundForwardTo" | "companyName" | "address" | "representative" | "legalEmail" | "legalPhone" | "register" | "vatId" | "dpoContact" | "permits" | "disputeResolution" | "dataAuthority",
  string
>;

const F = ({ name, label, v, type = "text", area, rows = 3, help, placeholder }: { name: keyof SettingsValues; label: string; v: SettingsValues; type?: string; area?: boolean; rows?: number; help?: string; placeholder?: string }) => (
  <div className={area ? "sm:col-span-2" : ""}>
    <label className="label">{label}</label>
    {area ? (
      <textarea className="input" name={name} rows={rows} defaultValue={v[name]} placeholder={placeholder} />
    ) : (
      <input className="input" type={type} name={name} defaultValue={v[name]} placeholder={placeholder} />
    )}
    {help && <p className="mt-1 text-xs text-zinc-500">{help}</p>}
  </div>
);

export function SettingsForm({ initial: v }: { initial: SettingsValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="space-y-6">
      <section className="card grid grid-cols-1 gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Genel</h2>
        <F name="name" label="Firma / marka adı" v={v} />
        <F name="defaultBookingUrl" label="Varsayılan randevu linki" type="url" v={v} />
        <F
          name="whatsappChannelUrl"
          label="Genel WhatsApp kanalı"
          type="url"
          v={v}
          placeholder="https://whatsapp.com/channel/…"
          help="Onay e-postasında “kanala katıl” kutusu. Seminer sonrası yönlendirme boşsa, randevu süresi dolunca linkler buraya gider."
        />
        <F
          name="afterRedirect"
          label="Seminer sonrası yönlendirme (4. kademe)"
          v={v}
          placeholder="+49 176 1234567 veya https://…"
          help="Randevu süresi dolunca (varsayılan seminer bitiminden 30 saat sonra) tüm linkler buraya gider. WhatsApp numarası girersen mesajda seminer, danışman, kayıtlıysa ad ve kod hazır yazılı gelir. Seminerde ayrı değer girilirse o geçerli."
        />
      </section>
      <section className="card grid grid-cols-1 gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">E-posta gönderici (Brevo&apos;da doğrulanmış olmalı)</h2>
        <F name="senderName" label="Gönderen adı" v={v} />
        <F name="senderEmail" label="Gönderen e-posta" type="email" v={v} />
        <F name="replyToEmail" label="Yanıt adresi (reply-to)" type="email" v={v} />
      </section>
      <section className="card grid grid-cols-1 gap-4 sm:grid-cols-2" id="gelen-kutusu">
        <h2 className="text-lg font-semibold sm:col-span-2">Gelen kutusu</h2>
        <F
          name="inboundForwardTo"
          label="Gelen e-postaları ayrıca ilet"
          v={v}
          placeholder="ornek@firma.de, diger@firma.de"
          help="Gönderen adrese (info@) gelen e-postalar panelde Gelen kutusu'nda görünür ve bu adres(ler)e de iletilir. Her adres Cloudflare > Email Routing > Destination addresses'ta doğrulanmış olmalı. Virgülle ayırın."
        />
      </section>
      <section className="card grid grid-cols-1 gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Impressum / Datenschutz bilgileri</h2>
        <F name="companyName" label="Şirket unvanı" v={v} />
        <F name="representative" label="Yetkili kişi" v={v} />
        <F name="address" label="Adres" v={v} area />
        <F name="legalEmail" label="İletişim e-postası" type="email" v={v} />
        <F name="legalPhone" label="Telefon" v={v} />
        <F name="register" label="Ticaret sicili (HRB …)" v={v} />
        <F name="vatId" label="USt-IdNr." v={v} />
        <F name="dpoContact" label="Veri koruma sorumlusu (varsa)" v={v} />
        <F name="permits" label="Meslek izinleri (§34c/§34d/§34f GewO, izin veren kurum, sicil no)" v={v} area />
        <F name="disputeResolution" label="Verbraucherstreitbeilegung metni" v={v} area />
        <F name="dataAuthority" label="Veri koruma denetim makamı (Datenschutz-Aufsichtsbehörde)" v={v} area />
        <F
          name="contactTeam"
          label="Kayıt sonrası iletişim kuracak kişi/ekip (Almanca)"
          v={v}
          placeholder="z. B. Max Muster und sein Team"
          help="Kayıt formundaki isteğe bağlı iletişim izninde ve Datenschutz'ta bu isim geçer. Boşsa: Yetkili kişi + „und sein Team“."
        />
        <F
          name="erstinformation"
          label="Erstinformation metni (Almanca, isteğe bağlı)"
          v={v}
          area
          rows={10}
          help="Boşsa yukarıdaki bilgilerden otomatik oluşturulur. Kendi metninizi yazarsanız: '## Başlık' satırı başlık olur, boş satır yeni paragraf."
        />
      </section>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
