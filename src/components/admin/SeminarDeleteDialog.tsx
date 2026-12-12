"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { bulkDeleteSeminarsAction } from "@/app/admin/actions";

export type DeletableSeminar = { id: string; title: string; regs: number; clicks: number; status: string };

function Submit({ disabled, label }: { disabled: boolean; label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
      disabled={pending || disabled}
    >
      {pending ? "Siliniyor…" : label}
    </button>
  );
}

const hasData = (s: DeletableSeminar) => s.regs + s.clicks > 0;

/**
 * Confirmation dialog for deleting one or more seminars. It says per seminar what will happen:
 * no data -> removed for good; with data -> moved to "Silinenler" (restorable), or removed for good with
 * all registrations only when "kalıcı sil" is ticked and the confirmation word is typed.
 */
export function SeminarDeleteDialog({
  items,
  confirmWord,
  trashView = false,
  onClose,
}: {
  items: DeletableSeminar[];
  confirmWord: string;
  /** In "Silinenler": every delete is permanent. */
  trashView?: boolean;
  /** Mount the dialog only while it should be open; it opens itself. */
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [permanentChoice, setPermanent] = useState(false);
  const [typed, setTyped] = useState("");
  const withData = items.filter(hasData);
  const empty = items.filter((s) => !hasData(s));
  const permanent = trashView || permanentChoice;
  const needsWord = permanent && withData.length > 0;
  const wordOk = typed.trim().toLocaleUpperCase("tr") === confirmWord;
  const totalRegs = withData.reduce((a, s) => a + s.regs, 0);

  return (
    <dialog
      ref={(d) => {
        ref.current = d;
        if (d && !d.open) d.showModal();
      }}
      onClose={() => {
        setPermanent(false);
        setTyped("");
        onClose();
      }}
      className="m-auto w-[min(94vw,560px)] rounded-xl p-0 shadow-2xl backdrop:bg-black/40"
    >
      <form action={bulkDeleteSeminarsAction} className="space-y-4 p-6 text-left text-sm">
        {items.map((s) => (
          <input key={s.id} type="hidden" name="ids" value={s.id} />
        ))}
        {trashView && <input type="hidden" name="view" value="trash" />}
        {permanent && <input type="hidden" name="permanent" value="on" />}
        <h2 className="text-lg font-semibold">
          {items.length === 1 ? `“${items[0].title}” silinsin mi?` : `${items.length} seminer silinsin mi?`}
        </h2>

        {empty.length > 0 && (
          <div>
            <p className="font-medium">
              {empty.length === 1 && items.length === 1 ? "Bu seminerde" : `${empty.length} seminerde`} kayıt ve link tıklaması yok: tamamen silinir, link adresi tekrar kullanılabilir.
            </p>
            {items.length > 1 && <TitleList list={empty} />}
          </div>
        )}

        {withData.length > 0 && (
          <div className="space-y-2 rounded-lg bg-amber-50 p-3">
            <p className="font-medium text-amber-900">
              {withData.length === 1 && items.length === 1 ? "Bu seminerde veri var" : `${withData.length} seminerde veri var`} ({totalRegs} kayıt):
            </p>
            <TitleList list={withData} showCounts />
            {permanent ? (
              <ul className="list-disc space-y-1 pl-5 text-red-800">
                <li>Seminer, tüm kayıtlar, link tıklamaları ve gönderilen e-posta kayıtları <b>kalıcı olarak silinir</b>. Geri alınamaz.</li>
                <li>Paylaşılmış linkler ve kişisel linkler “bulunamadı” gösterir.</li>
              </ul>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-ink-soft">
                <li>“Silinenler” bölümüne taşınır: listede ve istatistiklerde görünmez.</li>
                <li>Linkleri ve kişisel linkleri kapanır, hatırlatma e-postası gitmez.</li>
                <li>Kayıtlar silinmez; istersen geri alabilir ya da Silinenler’den kalıcı silebilirsin.</li>
              </ul>
            )}
            {!trashView && (
              <label className="flex items-start gap-2 pt-1">
                <input type="checkbox" checked={permanentChoice} onChange={(e) => setPermanent(e.target.checked)} className="mt-0.5" />
                <span>Hayır, bunları da kayıtlarıyla birlikte <b>kalıcı sil</b> (test seminerleri için)</span>
              </label>
            )}
            {needsWord && (
              <label className="block pt-1">
                <span className="text-red-800">
                  Onaylamak için <b>{confirmWord}</b> yaz:
                </span>
                <input
                  name="confirm"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  className="mt-1 w-full rounded-lg border border-red-300 px-3 py-2"
                  aria-label={`Onay için ${confirmWord} yazın`}
                />
              </label>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => ref.current?.close()} className="btn-secondary py-2 text-sm">
            Vazgeç
          </button>
          <Submit
            disabled={items.length === 0 || (needsWord && !wordOk)}
            label={permanent || withData.length === 0 ? "Evet, kalıcı sil" : "Evet, sil"}
          />
        </div>
      </form>
    </dialog>
  );
}

function TitleList({ list, showCounts = false }: { list: DeletableSeminar[]; showCounts?: boolean }) {
  const shown = list.slice(0, 8);
  return (
    <ul className="mt-1 space-y-0.5 text-ink-soft">
      {shown.map((s) => (
        <li key={s.id}>
          • {s.title}
          {showCounts && (
            <span className="text-xs">
              {" "}
              ({s.regs} kayıt, {s.clicks} tıklama)
            </span>
          )}
        </li>
      ))}
      {list.length > shown.length && <li>… ve {list.length - shown.length} tane daha</li>}
    </ul>
  );
}

/** Single "Sil" button (seminar detail page) that opens the dialog for this seminar. */
export function SeminarDeleteButton({ seminar, confirmWord, className }: { seminar: DeletableSeminar; confirmWord: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "btn-secondary text-red-700"}
        aria-label={seminar.status === "deleted" ? "Semineri kalıcı sil" : "Semineri sil"}
      >
        {seminar.status === "deleted" ? "Kalıcı sil" : "Sil"}
      </button>
      {open && (
        <SeminarDeleteDialog
          items={[seminar]}
          confirmWord={confirmWord}
          trashView={seminar.status === "deleted"}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
