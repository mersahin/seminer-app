import type { Seminar } from "@/lib/data";
import { t } from "@/lib/i18n";
import { formatInZone } from "@/lib/time";
import { LocalTime } from "./LocalTime";

export function SeminarHeader({ seminar, consultantName }: { seminar: Seminar; consultantName?: string }) {
  const d = t(seminar.locale);
  return (
    <header className="mb-6 space-y-2">
      <h1 className="text-2xl font-bold sm:text-3xl">{seminar.title}</h1>
      <p className="font-medium text-blue-700">
        {formatInZone(seminar.startsAt, seminar.timezone, seminar.locale)} · {d.whenGermany}
      </p>
      <LocalTime iso={seminar.startsAt.toISOString()} seminarZone={seminar.timezone} locale={seminar.locale} label={d.whenLocal} />
      {consultantName && <p className="text-sm text-zinc-500">{consultantName}</p>}
      {seminar.description && <p className="whitespace-pre-line pt-2 text-zinc-700">{seminar.description}</p>}
    </header>
  );
}
