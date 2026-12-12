/** Labels for the admin "Gönderilen e-postalar" screen (pure). */
import { kindInfo } from "./email-templates";
import type { ReminderStep } from "./reminders";

export const STATUS_LABELS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "bad" | "muted" }> = {
  queued: { label: "Sırada", tone: "muted" },
  sent: { label: "Gönderildi", tone: "info" },
  delivered: { label: "Teslim edildi", tone: "ok" },
  opened: { label: "Açıldı", tone: "ok" },
  clicked: { label: "Tıklandı", tone: "ok" },
  unsubscribed: { label: "Gönderilmedi (abonelikten çıkmış)", tone: "warn" },
  skipped: { label: "Atlandı (e-posta servisi yok)", tone: "muted" },
  failed: { label: "Hata", tone: "bad" },
  soft_bounce: { label: "Geçici iade", tone: "warn" },
  hard_bounce: { label: "Kalıcı iade", tone: "bad" },
  blocked: { label: "Engellendi", tone: "bad" },
  invalid_email: { label: "Geçersiz adres", tone: "bad" },
  spam: { label: "Spam bildirildi", tone: "bad" },
  error: { label: "Hata", tone: "bad" },
};

export function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? { label: status, tone: "muted" as const };
}

export function kindLabel(kind: string, steps: ReminderStep[] = []): string {
  if (kind === "resend") return "Kayıt onayı (tekrar)";
  if (kind === "consultant_notice") return "Danışman bildirimi";
  const info = kindInfo(kind, steps);
  return info.label;
}

/** Which service sent it, from the id format: Brevo ids look like <…@smtp-relay.mailin.fr>. */
export function providerOf(providerMessageId: string): string {
  if (/mailin|brevo|sendinblue/i.test(providerMessageId)) return "Brevo";
  if (/^[\w-]+$/.test(providerMessageId)) return "SMTP2GO";
  return "";
}
