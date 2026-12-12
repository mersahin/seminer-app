"use client";

import Link from "next/link";
import { useState } from "react";
import { restoreSeminarAction } from "@/app/admin/actions";
import { SeminarDeleteDialog, type DeletableSeminar } from "./SeminarDeleteDialog";

export type SeminarRow = DeletableSeminar & { date: string; statusLabel: string; pool: number; joins: number };

/** Admin seminar list with row checkboxes, bulk delete and (in "Silinenler") restore. */
export function SeminarTable({ rows, maxRegs, confirmWord, trashView = false }: { rows: SeminarRow[]; maxRegs: number; confirmWord: string; trashView?: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogItems, setDialogItems] = useState<DeletableSeminar[] | null>(null);
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const chosen = rows.filter((r) => selected.has(r.id));
  const emptyIds = rows.filter((r) => r.regs + r.clicks === 0).map((r) => r.id);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          disabled={chosen.length === 0}
          onClick={() => setDialogItems(chosen)}
          className="rounded-lg border border-red-300 px-3 py-1.5 font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
        >
          {trashView ? "Seçilenleri kalıcı sil" : "Seçilenleri sil"} ({chosen.length})
        </button>
        {!trashView && emptyIds.length > 0 && (
          <button type="button" onClick={() => setSelected(new Set(emptyIds))} className="text-zinc-600 hover:text-terra hover:underline">
            Verisi olmayanları seç ({emptyIds.length})
          </button>
        )}
        {selected.size > 0 && (
          <button type="button" onClick={() => setSelected(new Set())} className="text-zinc-500 hover:underline">
            Seçimi temizle
          </button>
        )}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="w-8 p-3">
                <input
                  type="checkbox"
                  aria-label="Tümünü seç"
                  title="Tümünü seç"
                  checked={allChecked}
                  onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                />
              </th>
              <th className="p-3">Seminer</th>
              <th className="p-3">Tarih (Almanya)</th>
              <th className="p-3">Durum</th>
              <th className="p-3 text-right">Kayıt</th>
              <th className="p-3 text-right">Havuz</th>
              <th className="p-3 text-right">Link tıklama</th>
              <th className="p-3 text-right">Toplantıya giriş</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={`border-t border-zinc-100 hover:bg-zinc-50 ${selected.has(s.id) ? "bg-red-50/60" : ""}`}>
                <td className="p-3">
                  <input type="checkbox" aria-label={`${s.title} seç`} checked={selected.has(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} />
                </td>
                <td className="p-3 font-medium">
                  <Link href={`/admin/seminars/${s.id}`} className="text-blue-700 hover:underline">{s.title}</Link>
                  {trashView ? (
                    <form action={restoreSeminarAction} className="ml-2 inline">
                      <input type="hidden" name="id" value={s.id} />
                      <button className="text-xs font-normal text-zinc-500 hover:text-terra hover:underline">geri al</button>
                    </form>
                  ) : (
                    <Link
                      href={`/admin/seminars/new?from=${s.id}`}
                      className="ml-2 text-xs font-normal text-zinc-500 hover:text-terra hover:underline"
                      title="Bu seminerin bilgileriyle yeni seminer oluştur"
                    >
                      kopyala
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDialogItems([s])}
                    className="ml-2 text-xs font-normal text-zinc-400 hover:text-red-700 hover:underline"
                    title={trashView ? "Kalıcı sil" : "Sil"}
                  >
                    sil
                  </button>
                </td>
                <td className="p-3">{s.date}</td>
                <td className="p-3">{s.statusLabel}</td>
                <td className="p-3">
                  <div className="flex items-center justify-end gap-2" title={`${s.regs - s.pool} danışman linki · ${s.pool} havuz`}>
                    <div className="flex h-2.5 w-24 justify-start gap-[2px]">
                      <div className="flex h-full gap-[2px]" style={{ width: `${(s.regs / maxRegs) * 100}%` }}>
                        {s.regs - s.pool > 0 && <div className="h-full bg-series-1" style={{ flexGrow: s.regs - s.pool, borderRadius: s.pool ? 0 : "0 3px 3px 0" }} />}
                        {s.pool > 0 && <div className="h-full rounded-r-[3px] bg-series-2" style={{ flexGrow: s.pool }} />}
                      </div>
                    </div>
                    <span className="w-10 text-right font-semibold tabular-nums">{s.regs}</span>
                  </div>
                </td>
                <td className="p-3 text-right">{s.pool}</td>
                <td className="p-3 text-right">{s.clicks}</td>
                <td className="p-3 text-right">{s.joins}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dialogItems && <SeminarDeleteDialog items={dialogItems} confirmWord={confirmWord} trashView={trashView} onClose={() => setDialogItems(null)} />}
    </div>
  );
}
