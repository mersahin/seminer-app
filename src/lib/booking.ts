/**
 * Which booking (randevu) link a registrant is sent to at the booking stage, and why.
 * Pure, so the admin screens show exactly the link the redirect will use.
 *
 * With a consultant:    seminar-specific link -> consultant default -> seminar default -> tenant default
 * Without a consultant: seminar pool fallback -> seminar default -> tenant default
 */
export type BookingSource = "seminar_consultant" | "consultant" | "pool_fallback" | "seminar" | "tenant" | "none";

export type BookingInput = {
  /** Link set for this consultant in this seminar only (seminar_consultants.booking_url). */
  seminarOverride?: string | null;
  /** Consultant's default link (consultants.booking_url); null/undefined when there is no (active) consultant. */
  consultantDefault?: string | null;
  hasConsultant: boolean;
  poolFallbackUrl?: string | null;
  seminarDefault?: string | null;
  tenantDefault?: string | null;
};

const v = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

export function resolveBooking(i: BookingInput): { url: string | null; source: BookingSource } {
  const chain: [string | null, BookingSource][] = i.hasConsultant
    ? [
        [v(i.seminarOverride), "seminar_consultant"],
        [v(i.consultantDefault), "consultant"],
        [v(i.seminarDefault), "seminar"],
        [v(i.tenantDefault), "tenant"],
      ]
    : [
        [v(i.poolFallbackUrl), "pool_fallback"],
        [v(i.seminarDefault), "seminar"],
        [v(i.tenantDefault), "tenant"],
      ];
  for (const [url, source] of chain) if (url) return { url, source };
  return { url: null, source: "none" };
}

export const bookingSourceLabel: Record<BookingSource, string> = {
  seminar_consultant: "Bu seminere özel",
  consultant: "Danışmanın varsayılanı",
  pool_fallback: "Havuz yedek linki",
  seminar: "Seminerin varsayılanı",
  tenant: "Genel varsayılan (Ayarlar)",
  none: "Link yok",
};
