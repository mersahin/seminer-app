/**
 * "Seminer hazırlık kontrolü": a short list of what could go wrong on seminar day,
 * worked out from data the seminar page already has. Pure, so it can be unit-tested.
 */

export type ReadinessLevel = "ok" | "warn" | "error";
export type ReadinessCheck = { key: string; level: ReadinessLevel; title: string; detail?: string; href?: string };

export type ReadinessConsultant = { name: string; bookingUrl: string | null; email: string | null };

export type ReadinessInput = {
  seminarId: string;
  status: "draft" | "published" | "archived" | "deleted";
  meetingUrl: string;
  startsAt: Date;
  endAt: Date;
  /** Seminar or tenant default booking link (what consultants without their own link fall back to). */
  defaultBookingUrl: string | null;
  poolFallbackUrl: string | null;
  /** Stage 4 (after the booking window) is configured: WhatsApp number / link or channel. */
  hasAfterRedirect: boolean;
  consultants: ReadinessConsultant[];
  activeRegistrations: number;
  unassigned: number;
  manualDistribution: boolean;
  /** Registrations whose latest email failed, bounced or was blocked. */
  emailProblems: number;
  /** Emails still to go out to each active registrant (remaining reminders + seminar-day emails). */
  emailsPerRegistrantLeft: number;
  smtp2go: { configured: boolean; month: number; monthlyLimit: number; day: number; dailyLimit: number };
  turnstileConfigured: boolean;
  now?: Date;
};

const isHttpUrl = (u: string) => /^https:\/\/[^\s/]+\.[^\s]+/i.test(u.trim());

export function seminarReadiness(i: ReadinessInput): ReadinessCheck[] {
  const now = i.now ?? new Date();
  const edit = `/admin/seminars/${i.seminarId}/edit`;
  const out: ReadinessCheck[] = [];

  // Over (or in the trash): nothing to prepare any more.
  if (i.status === "deleted" || i.status === "archived" || i.endAt <= now) return out;

  out.push(
    i.status === "published"
      ? { key: "status", level: "ok", title: "Seminer yayında, linkler açık" }
      : { key: "status", level: "error", title: "Seminer taslak: linkler kapalı", detail: "Kayıt ve kişisel linkler çalışmaz. Düzenle'den durumu \"Yayında\" yapın.", href: edit },
  );

  const meeting = i.meetingUrl.trim();
  if (!meeting) out.push({ key: "meeting", level: "error", title: "Toplantı linki girilmemiş", detail: "Seminer başlarken linkler toplantıya yönlenemez.", href: edit });
  else if (!isHttpUrl(meeting)) out.push({ key: "meeting", level: "warn", title: "Toplantı linki geçerli görünmüyor", detail: `"${meeting}" https:// ile başlayan tam bir adres olmalı.`, href: edit });
  else out.push({ key: "meeting", level: "ok", title: "Toplantı linki girilmiş" });

  const active = i.consultants;
  const noBooking = active.filter((c) => !c.bookingUrl?.trim());
  if (!active.length) {
    out.push({ key: "consultants", level: "warn", title: "Seminere danışman eklenmemiş", detail: "Herkes genel linkten gelir ve randevu aşamasında varsayılan linke gider.", href: edit });
  } else if (noBooking.length && !i.defaultBookingUrl) {
    out.push({ key: "booking", level: "error", title: `${noBooking.length} danışmanın randevu linki yok, varsayılan randevu linki de yok`, detail: `${names(noBooking)}. Bu danışmanların katılımcıları 45. dakikadan sonra bir randevu sayfasına yönlenemez. Danışmana link girin veya seminerde/Ayarlar'da varsayılan randevu linki tanımlayın.`, href: "/admin/consultants" });
  } else if (noBooking.length) {
    out.push({ key: "booking", level: "warn", title: `${noBooking.length} danışmanın kendi randevu linki yok`, detail: `${names(noBooking)}. Katılımcıları varsayılan randevu linkine gider.`, href: "/admin/consultants" });
  } else {
    out.push({ key: "booking", level: "ok", title: "Tüm danışmanların randevu linki var" });
  }

  const noEmail = active.filter((c) => !c.email?.trim());
  if (noEmail.length) out.push({ key: "consultant-email", level: "warn", title: `${noEmail.length} danışmanın e-postası yok`, detail: `${names(noEmail)}. Yeni katılımcı bildirimi bu danışmanlara gitmez.`, href: "/admin/consultants" });

  if (i.unassigned > 0) {
    out.push({
      key: "unassigned",
      level: "warn",
      title: `${i.unassigned} kayıt danışmana atanmamış`,
      detail: i.poolFallbackUrl ? "Atanmazlarsa randevu aşamasında yedek linke giderler." : "Atanmazlarsa randevu aşamasında varsayılan randevu linkine giderler.",
      href: `/admin/seminars/${i.seminarId}?f=unassigned#kayitlar`,
    });
  }

  if (!i.hasAfterRedirect) out.push({ key: "after", level: "warn", title: "Seminer sonrası yönlendirme (4. kademe) tanımlı değil", detail: "Randevu süresi bitince linkler bir sonraki seminere veya randevu linkine gider. Ayarlar'da veya seminerde WhatsApp numarası girilebilir.", href: edit });

  if (i.emailProblems > 0) out.push({ key: "email-problems", level: "warn", title: `${i.emailProblems} kişiye son e-posta ulaşmadı`, detail: "Hata, iade veya engelleme. Adresi kontrol edip kişiyi düzeltebilir ya da telefonla ulaşabilirsiniz.", href: `/admin/emails/sent?seminar=${i.seminarId}&status=problem` });

  const upcoming = i.activeRegistrations * i.emailsPerRegistrantLeft;
  if (i.smtp2go.configured && upcoming > 0) {
    const room = (limit: number, used: number) => (limit > 0 ? Math.max(0, limit - used) : Infinity);
    const left = Math.min(room(i.smtp2go.monthlyLimit, i.smtp2go.month), room(i.smtp2go.dailyLimit, i.smtp2go.day));
    if (upcoming > left) {
      out.push({ key: "quota", level: "warn", title: `E-posta limiti yetmeyebilir: yaklaşık ${upcoming} e-posta gidecek, SMTP2GO'da ${left} kaldı`, detail: "Limit dolunca gönderim kendiliğinden Brevo'ya geçer (ücretsiz pakette günde 300). Gerekirse Ayarlar'dan limiti güncelleyin veya SMTP2GO paketini büyütün.", href: "/admin/settings" });
    } else {
      out.push({ key: "quota", level: "ok", title: `E-posta limiti yeterli (yaklaşık ${upcoming} e-posta gidecek)` });
    }
  }

  if (!i.turnstileConfigured) out.push({ key: "turnstile", level: "warn", title: "Kayıt formunda bot koruması (Turnstile) kapalı", detail: "Linkler herkese açık paylaşılınca sahte kayıt riski artar. Hız sınırı ve gizli alan yine çalışıyor; Turnstile anahtarları girilince ek koruma açılır." });

  return out;
}

function names(cs: ReadinessConsultant[]): string {
  const shown = cs.slice(0, 5).map((c) => c.name);
  return shown.join(", ") + (cs.length > 5 ? ` ve ${cs.length - 5} kişi daha` : "");
}
