import type React from "react";
import { updateRegistrantAction } from "@/app/admin/actions";
import { InlineEdit } from "@/components/admin/InlineEdit";
import { formatPhone } from "@/lib/phone";

type R = { id: string; firstName: string; lastName: string; email: string; phone: string | null; whatsappConsent: boolean };

const input = "h-7 rounded border border-zinc-300 px-1 text-sm";

/** Registrant name as text + pencil; edits first and last name. */
export function RegistrantNameEdit({ r }: { r: R }) {
  return (
    <InlineEdit action={updateRegistrantAction} editLabel="Adı düzenle" display={<span>{r.firstName} {r.lastName}</span>}>
      <input type="hidden" name="registrationId" value={r.id} />
      <input name="firstName" defaultValue={r.firstName} required maxLength={100} aria-label="Ad" placeholder="Ad" className={`${input} w-28`} />
      <input name="lastName" defaultValue={r.lastName} required maxLength={100} aria-label="Soyad" placeholder="Soyad" className={`${input} w-28`} />
    </InlineEdit>
  );
}

/** E-mail, phone and WhatsApp consent as text + pencil. */
export function RegistrantContactEdit({ r }: { r: R }) {
  return (
    <InlineEdit
      action={updateRegistrantAction}
      editLabel="İletişim bilgilerini düzenle"
      display={
        <span className="block">
          <span className="block">{r.email}</span>
          {r.phone ? (
            <span className="block text-zinc-500">
              {formatPhone(r.phone)}
              {r.whatsappConsent && <span className="ml-1 rounded bg-green-100 px-1 text-[10px] font-semibold text-green-800" title="WhatsApp hatırlatma onayı var">WA</span>}
            </span>
          ) : (
            <span className="block text-xs text-zinc-400">telefon yok</span>
          )}
        </span>
      }
    >
      <input type="hidden" name="registrationId" value={r.id} />
      <input type="hidden" name="whatsappConsentField" value="1" />
      <span className="flex flex-col gap-1">
        <input name="email" type="email" defaultValue={r.email} required aria-label="E-posta" placeholder="E-posta" className={`${input} w-56`} />
        <input name="phone" type="tel" defaultValue={r.phone ? formatPhone(r.phone) : ""} aria-label="Telefon" placeholder="+49 176 … / +90 532 …" title="Başında 0 olan numara Almanya kabul edilir. Türkiye için +90 yazın. Boş bırakılırsa numara silinir." className={`${input} w-56`} />
        <label className="flex items-center gap-1 text-xs" title="Yalnızca kişi WhatsApp ile hatırlatma almayı kabul ettiyse işaretleyin.">
          <input type="checkbox" name="whatsappConsent" defaultChecked={r.whatsappConsent} /> WhatsApp hatırlatma onayı var
        </label>
      </span>
    </InlineEdit>
  );
}

/** Phone only (WhatsApp list). `warn` is shown next to the number, e.g. "(numara anlaşılamadı)". */
export function RegistrantPhoneEdit({ r, warn }: { r: Pick<R, "id" | "phone">; warn?: React.ReactNode }) {
  return (
    <InlineEdit
      action={updateRegistrantAction}
      editLabel="Telefonu düzenle"
      display={
        <span className="whitespace-nowrap">
          {r.phone ? formatPhone(r.phone) : <span className="text-zinc-400">telefon yok</span>}
          {warn}
        </span>
      }
    >
      <input type="hidden" name="registrationId" value={r.id} />
      <input name="phone" type="tel" defaultValue={r.phone ? formatPhone(r.phone) : ""} aria-label="Telefon" placeholder="+49 176 … / +90 532 …" title="Başında 0 olan numara Almanya kabul edilir. Türkiye için +90 yazın. Boşaltılırsa numara ve WhatsApp onayı silinir." className={`${input} w-48`} />
    </InlineEdit>
  );
}
