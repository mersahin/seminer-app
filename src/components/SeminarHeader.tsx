import type { Seminar } from "@/lib/data";
import { t } from "@/lib/i18n";
import { formatInZone } from "@/lib/time";
import { Countdown } from "./Countdown";
import { LocalTime } from "./LocalTime";

export function SeminarHeader({ seminar, consultantName, showDescription = true, showCountdown = true }: { seminar: Seminar; consultantName?: string; showDescription?: boolean; showCountdown?: boolean }) {
  const d = t(seminar.locale);
  return (
    <header className="space-y-5">
      <p className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3 py-1 text-xs font-medium uppercase tracking-widest text-ink-soft">
        <span className="pulse-ring h-2 w-2 rounded-full bg-terra" />
        {seminar.locale === "de" ? "Kostenloses Live-Online-Seminar" : "Ücretsiz canlı online seminer"}
      </p>
      <h1 className="font-display animate-fade-up text-4xl font-medium leading-tight sm:text-5xl" style={{ animationDelay: "0.08s" }}>
        {seminar.title}
      </h1>
      <div className="animate-fade-up rounded-2xl border border-ink/10 bg-white/70 p-4" style={{ animationDelay: "0.16s" }}>
        <p className="flex items-start gap-2 font-semibold text-ink">
          <CalendarIcon />
          <span>
            {formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)}{" "}
            <span className="whitespace-nowrap font-normal text-ink-soft">· {d.whenGermany}</span>
          </span>
        </p>
        <div className="mt-1 pl-7">
          <LocalTime iso={seminar.startsAt.toISOString()} seminarZone={seminar.timezone} locale={seminar.locale} label={d.whenLocal} />
        </div>
        {showCountdown && (
          <div className="mt-4">
            <Countdown iso={seminar.startsAt.toISOString()} locale={seminar.locale} />
          </div>
        )}
      </div>
      {consultantName && (
        <p className="animate-fade-up text-sm text-ink-soft" style={{ animationDelay: "0.2s" }}>
          {seminar.locale === "de" ? "Eingeladen von" : "Davet eden"}: <span className="font-semibold text-ink">{consultantName}</span>
        </p>
      )}
      {showDescription && seminar.description && (
        <p className="animate-fade-up whitespace-pre-line text-lg leading-relaxed text-ink-soft" style={{ animationDelay: "0.24s" }}>
          {seminar.description}
        </p>
      )}
    </header>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-terra" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}
