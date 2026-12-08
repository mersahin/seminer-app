import { formatInZone } from "./time";

/**
 * Phone number as wa.me expects it: international format, digits only.
 * "0176 1234567" -> "491761234567" (German national numbers by default), "+90 532…" / "0090 532…" -> "90532…".
 */
export function waNumber(phone: string | null | undefined, defaultCountry = "49"): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = defaultCountry + digits.slice(1);
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export type WaStage = "confirm" | "5d" | "3d" | "1d" | "1h" | "now";

export const WA_STAGES: { id: WaStage; label: string }[] = [
  { id: "confirm", label: "Kayıt sonrası" },
  { id: "5d", label: "5 gün önce" },
  { id: "3d", label: "3 gün önce" },
  { id: "1d", label: "1 gün önce" },
  { id: "1h", label: "1 saat önce" },
  { id: "now", label: "Başlıyor" },
];

export function isWaStage(v: unknown): v is WaStage {
  return WA_STAGES.some((s) => s.id === v);
}

/** Pre-filled WhatsApp text for a manual reminder. Brand: "Almanya'da Emlak" only. */
export function waMessage(args: {
  stage: WaStage;
  locale: string;
  firstName: string;
  title: string;
  startsAt: Date;
  timezone: string;
  link: string;
  brand: string;
}): string {
  const { stage, firstName, title, link, brand } = args;
  const when = formatInZone(args.startsAt, args.timezone, args.locale);
  if (args.locale === "de") {
    const intro = {
      confirm: `vielen Dank für Ihre Anmeldung zum Seminar „${title}“ am ${when}.`,
      "5d": `in 5 Tagen ist unser Seminar „${title}“ (${when}). Notieren Sie sich gern schon Ihre Fragen.`,
      "3d": `in 3 Tagen ist es so weit: „${title}“ am ${when}. Schauen Sie gern gemeinsam mit Ihrem Partner zu.`,
      "1d": `morgen findet unser Seminar „${title}“ statt (${when}).`,
      "1h": `in 1 Stunde beginnt unser Seminar „${title}“.`,
      now: `unser Seminar „${title}“ beginnt jetzt.`,
    }[stage];
    return `Hallo ${firstName}, ${intro}\n\nIhr persönlicher Teilnahmelink: ${link}\n\nViele Grüße\n${brand}`;
  }
  const intro = {
    confirm: `"${title}" seminerimize kaydınız için teşekkürler. Seminer ${when} (Almanya saati) başlıyor.`,
    "5d": `"${title}" seminerimize 5 gün kaldı (${when}). Sorularınızı şimdiden not edebilirsiniz.`,
    "3d": `"${title}" seminerimize 3 gün kaldı (${when}). Eşinizle birlikte izleyebilirsiniz.`,
    "1d": `"${title}" seminerimiz yarın (${when}).`,
    "1h": `"${title}" seminerimiz 1 saat sonra başlıyor.`,
    now: `"${title}" seminerimiz şimdi başlıyor.`,
  }[stage];
  return `Merhaba ${firstName}, ${intro}\n\nKişisel katılım linkiniz: ${link}\n\nSevgiler\n${brand}`;
}

export function waLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
