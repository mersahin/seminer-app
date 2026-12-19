/** Lead follow-up statuses (shared by server and client code; no database imports here). */
export const FOLLOWUP_STATUSES = ["new", "contacted", "unreachable", "appointment", "customer", "not_interested"] as const;
export type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number];

export const followupStatusLabel: Record<FollowupStatus, string> = {
  new: "Yeni",
  contacted: "Görüşüldü",
  unreachable: "Ulaşılamadı",
  appointment: "Randevu verildi",
  customer: "Müşteri oldu",
  not_interested: "İlgilenmiyor",
};

export const isFollowupStatus = (v: unknown): v is FollowupStatus => typeof v === "string" && (FOLLOWUP_STATUSES as readonly string[]).includes(v);

