"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { deleteConsultantAction } from "@/app/admin/actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60" disabled={pending}>
      {pending ? "Siliniyor…" : "Evet, sil"}
    </button>
  );
}

/** Delete button with a confirmation dialog that explains what happens to links, registrations and stats. */
export function DeleteConsultantButton({
  id,
  name,
  registrations,
  openRegistrations,
  className,
}: {
  id: string;
  name: string;
  /** All registrations attributed to the consultant. */
  registrations: number;
  /** Registrations in seminars that have not ended yet. */
  openRegistrations: number;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={className ?? "text-xs text-red-600 hover:underline"}>
        Sil
      </button>
      <dialog ref={ref} className="m-auto w-[min(92vw,480px)] rounded-xl p-0 shadow-2xl backdrop:bg-black/40">
        <form action={deleteConsultantAction} className="space-y-4 p-6 text-left text-sm">
          <input type="hidden" name="id" value={id} />
          <h2 className="text-lg font-semibold">{name} silinsin mi?</h2>
          {registrations === 0 ? (
            <p>Bu danışmana ait kayıt yok. Danışman tamamen silinir ve link kodu tekrar kullanılabilir.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-ink-soft">
              <li>Danışman listeden kalkar, yeni kayıt ve havuz ataması almaz.</li>
              <li>Paylaşılmış linkleri bozulmaz: genel seminer linki gibi çalışır (danışman adı görünmez).</li>
              <li>{registrations} mevcut kayıt ve geçmiş istatistikler korunur, raporlarda “(silindi)” olarak görünür.</li>
              <li>Kayıtlıların seminer sonrası randevu yönlendirmesi varsayılan randevu linkine gider.</li>
              <li>İstersen sonra “Silinen danışmanlar” bölümünden geri alabilirsin.</li>
            </ul>
          )}
          {openRegistrations > 0 && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3">
              <input type="checkbox" name="redistribute" defaultChecked className="mt-0.5" />
              <span>
                Henüz bitmemiş seminerlerdeki <b>{openRegistrations}</b> kaydı havuzdaki diğer danışmanlara dağıt
              </span>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => ref.current?.close()} className="btn-secondary py-2 text-sm">
              Vazgeç
            </button>
            <Submit />
          </div>
        </form>
      </dialog>
    </>
  );
}
