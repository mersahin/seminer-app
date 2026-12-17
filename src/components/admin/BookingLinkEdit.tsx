"use client";

import { updateConsultantBookingAction, updateSeminarBookingAction } from "@/app/admin/actions";
import { InlineEdit } from "./InlineEdit";

const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/**
 * Inline editor for a booking (randevu) link: the consultant's default, or (with seminarId) the link for
 * one consultant in one seminar only. Empty = fall back (shown as `emptyLabel`).
 */
export function BookingLinkEdit({
  consultantId,
  seminarId,
  value,
  emptyLabel,
  wide = false,
}: {
  consultantId: string;
  seminarId?: string;
  value: string | null;
  emptyLabel: string;
  wide?: boolean;
}) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1 ${wide ? "" : "min-w-[9.5rem]"}`} data-testid={seminarId ? "seminar-booking-edit" : "consultant-booking-edit"}>
      <InlineEdit
        action={seminarId ? updateSeminarBookingAction : updateConsultantBookingAction}
        editLabel={seminarId ? "Bu seminere özel randevu linkini düzenle" : "Varsayılan randevu linkini düzenle"}
        display={
          value ? (
            <span className={`font-mono text-xs ${wide ? "" : "inline-block max-w-[16rem] truncate align-bottom"}`} title={value}>{shortUrl(value)}</span>
          ) : (
            <span className="text-zinc-400">{emptyLabel}</span>
          )
        }
      >
        <input type="hidden" name="consultantId" value={consultantId} />
        {seminarId && <input type="hidden" name="seminarId" value={seminarId} />}
        <input
          name="bookingUrl"
          type="text"
          inputMode="url"
          defaultValue={value ?? ""}
          placeholder="https://calendly.com/…  (boş = varsayılan)"
          aria-label="Randevu linki"
          className={`h-8 rounded border border-zinc-300 px-2 font-mono text-xs ${wide ? "w-[min(32rem,70vw)]" : "w-[min(20rem,60vw)]"}`}
        />
      </InlineEdit>
      {value && (
        <a href={value} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-blue-700 hover:underline" title="Linki yeni sekmede aç">↗</a>
      )}
    </span>
  );
}

const tones: Record<string, string> = {
  seminar_consultant: "bg-[#c8553d]/15 text-[#8a3324]",
  consultant: "bg-sage/20 text-ink",
  pool_fallback: "bg-[#2a78b5]/15 text-[#1d5683]",
  seminar: "bg-zinc-100 text-zinc-700",
  tenant: "bg-zinc-100 text-zinc-700",
  none: "bg-red-100 text-red-800",
};

export function BookingSourceBadge({ source, label }: { source: string; label: string }) {
  return <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${tones[source] ?? tones.seminar}`}>{label}</span>;
}
