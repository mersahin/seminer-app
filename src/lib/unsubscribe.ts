/**
 * Email categories and unsubscribe links (pure, no DB).
 *
 * Every participant email except the confirmation the person just asked for belongs to a category.
 * A person can leave one category or all emails; the choice is stored per address (email_preferences)
 * and checked before each send. Links carry a signed registration id, never the address itself.
 */
export type EmailCategory = "reminders" | "followup" | "updates";
export const ALL = "all";

export const EMAIL_CATEGORIES: { key: EmailCategory; tr: string; de: string; trHint: string; deHint: string }[] = [
  {
    key: "reminders",
    tr: "Seminer hatırlatmaları",
    de: "Seminar-Erinnerungen",
    trHint: "Seminerden önceki hatırlatmalar ve \"Başlıyoruz\" e-postası",
    deHint: "Erinnerungen vor dem Seminar und die \"Es geht los\"-E-Mail",
  },
  {
    key: "followup",
    tr: "Katılım ve takip e-postaları",
    de: "Teilnahme- und Folge-E-Mails",
    trHint: "\"Sizi bekliyoruz\" ve \"Sizi göremedik\" e-postaları",
    deHint: "\"Wir warten auf Sie\" und \"Wir haben Sie vermisst\"",
  },
  {
    key: "updates",
    tr: "Duyurular ve yeni seminerler",
    de: "Neuigkeiten und neue Seminare",
    trHint: "Yeni seminer duyuruları ve güncel bilgiler (WhatsApp dahil)",
    deHint: "Hinweise auf neue Seminare und Neuigkeiten (auch per WhatsApp)",
  },
];

/** Category of an email kind; null = transactional (the confirmation the person requested). */
export function categoryOf(kind: string): EmailCategory | null {
  if (kind === "confirmation" || kind === "resend") return null;
  if (kind === "reminder_waiting" || kind === "reminder_missed") return "followup";
  if (kind === "starting_now" || kind.startsWith("reminder_")) return "reminders";
  if (kind.startsWith("update")) return "updates";
  return null;
}

export function categoryLabel(cat: EmailCategory, locale: string): string {
  const c = EMAIL_CATEGORIES.find((x) => x.key === cat)!;
  return locale === "de" ? c.de : c.tr;
}

/** True when this address must not get an email of this kind. */
export function isSuppressed(unsubscribed: readonly string[] | null | undefined, kind: string): boolean {
  const cat = categoryOf(kind);
  if (!cat || !unsubscribed?.length) return false;
  return unsubscribed.includes(ALL) || unsubscribed.includes(cat);
}

/** Normalise a submitted choice: known categories only; every category = "all". */
export function normalizeChoice(values: string[]): string[] {
  if (values.includes(ALL)) return [ALL];
  const keys = EMAIL_CATEGORIES.map((c) => c.key as string);
  const picked = keys.filter((k) => values.includes(k));
  return picked.length === keys.length ? [ALL] : picked;
}

/** After a new sign-up the person wants this seminar's emails again; "updates" only if ticked again. */
export function afterNewRegistration(unsubscribed: readonly string[], optedIntoUpdates: boolean): string[] {
  const wasAll = unsubscribed.includes(ALL);
  const keepUpdates = !optedIntoUpdates && (wasAll || unsubscribed.includes("updates"));
  return keepUpdates ? ["updates"] : [];
}
