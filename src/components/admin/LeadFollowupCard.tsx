"use client";

import { useActionState, useEffect, useRef } from "react";
import { addNoteAction, saveFollowupAction, type FollowupState } from "@/app/admin/(panel)/leads/[id]/actions";
import { FOLLOWUP_STATUSES, followupStatusLabel, type FollowupStatus } from "@/lib/lead-followup-status";

/** Lead page: status, "contact again on" day and internal notes. */
export function LeadFollowupCard({
  registrationId,
  status,
  followUpOn,
  today,
  notes,
}: {
  registrationId: string;
  status: FollowupStatus;
  followUpOn: string | null;
  today: string;
  notes: { id: string; body: string; author: string | null; when: string }[];
}) {
  const [saveState, save, saving] = useActionState<FollowupState, FormData>(saveFollowupAction, {});
  const [noteState, note, noting] = useActionState<FollowupState, FormData>(addNoteAction, {});
  const noteRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (noteState.ok) noteRef.current?.reset();
  }, [noteState.at, noteState.ok]);
  const due = followUpOn && followUpOn <= today;

  return (
    <section className="card space-y-4 text-sm" data-testid="lead-followup">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Takip</h2>
        {due && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">{followUpOn < today ? "Arama günü geçti" : "Bugün aranacak"}</span>}
      </div>
      <form action={save} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="registrationId" value={registrationId} />
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-ink-soft">Durum</span>
          <select name="status" defaultValue={status} className="rounded border border-zinc-300 px-2 py-1.5">
            {FOLLOWUP_STATUSES.map((s) => (
              <option key={s} value={s}>{followupStatusLabel[s]}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-ink-soft">Tekrar ara (tarih)</span>
          <input type="date" name="followUpOn" defaultValue={followUpOn ?? ""} className="rounded border border-zinc-300 px-2 py-1.5" />
        </label>
        <button className="btn-secondary py-1.5" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</button>
        {saveState.ok && <span className="text-green-800" role="status">{saveState.ok}</span>}
        {saveState.error && <span className="text-red-700" role="alert">{saveState.error}</span>}
      </form>

      <form ref={noteRef} action={note} className="space-y-2">
        <input type="hidden" name="registrationId" value={registrationId} />
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-soft">Not ekle (yalnızca ekip görür)</span>
          <textarea name="body" rows={3} maxLength={4000} required className="rounded border border-zinc-300 px-2 py-1.5" placeholder="Ör. Aradım, ocakta Köln'de daire bakıyor; 10 Ocak'ta tekrar ara." />
        </label>
        <div className="flex items-center gap-3">
          <button className="btn-secondary py-1.5" disabled={noting}>{noting ? "Ekleniyor…" : "Notu ekle"}</button>
          {noteState.ok && <span className="text-green-800" role="status">{noteState.ok}</span>}
          {noteState.error && <span className="text-red-700" role="alert">{noteState.error}</span>}
        </div>
      </form>

      {notes.length > 0 && (
        <ul className="space-y-2 border-t border-zinc-100 pt-3" data-testid="lead-notes">
          {notes.map((n) => (
            <li key={n.id}>
              <div className="text-xs text-zinc-500">{n.when}{n.author ? ` · ${n.author}` : ""}</div>
              <div className="whitespace-pre-line">{n.body}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
