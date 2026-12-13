/**
 * Phone numbers typed by registrants or admins -> one canonical E.164 form ("+491761234567").
 * Without a "+"/"00" prefix a leading 0 is read as a German national number (default country 49).
 * Country rules (national significant number length) for the two markets we serve:
 *   DE (+49): 6–13 digits after the country code, no leading 0.
 *   TR (+90): exactly 10 digits after the country code, starting with 2–5 (mobile 5xx).
 * Other countries: 8–15 digits in total (E.164 maximum).
 */
export type PhoneResult = { ok: true; e164: string } | { ok: false; error: string };

export function normalizePhone(raw: string | null | undefined, defaultCountry = "49"): PhoneResult | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (/[a-z]/i.test(trimmed)) return { ok: false, error: "Telefon numarasında harf olamaz." };
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = defaultCountry + digits.slice(1);
  } else if (/^(49|90)/.test(digits) && digits.length >= 11) {
    // "49176…" / "90532…" typed without "+": already includes the country code.
  } else if (/^5\d{9}$/.test(digits)) {
    digits = "90" + digits; // Turkish mobile without 0 / country code
  } else if (/^1[5-7]\d{8,9}$/.test(digits)) {
    digits = "49" + digits; // German mobile without 0
  } else {
    return { ok: false, error: "Ülke kodu eksik: numarayı +49… veya +90… ile ya da başında 0 ile yazın." };
  }
  if (digits.startsWith("49")) {
    const nsn = digits.slice(2);
    // "+49 (0)176…": drop the trunk zero people often keep after the country code.
    const n = nsn.startsWith("0") ? nsn.slice(1) : nsn;
    if (n.length < 6 || n.length > 13) return { ok: false, error: "Almanya numarası geçersiz (+49 sonrası 6–13 rakam olmalı)." };
    return { ok: true, e164: `+49${n}` };
  }
  if (digits.startsWith("90")) {
    const nsn = digits.slice(2);
    const n = nsn.startsWith("0") ? nsn.slice(1) : nsn;
    if (!/^[2-5]\d{9}$/.test(n)) return { ok: false, error: "Türkiye numarası geçersiz (+90 sonrası 10 rakam, ör. +90 532 123 45 67)." };
    return { ok: true, e164: `+90${n}` };
  }
  if (digits.startsWith("0")) return { ok: false, error: "Ülke kodu 0 ile başlayamaz." };
  if (digits.length < 8 || digits.length > 15) return { ok: false, error: "Telefon numarası 8–15 rakam olmalı." };
  return { ok: true, e164: `+${digits}` };
}

/** Readable grouping for display: "+49 176 1234567", "+90 532 123 45 67"; others "+CC rest". */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  if (!/^\+\d{8,15}$/.test(e164)) return e164; // legacy free text: show as typed
  if (e164.startsWith("+90") && e164.length === 13) {
    const n = e164.slice(3);
    return `+90 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 8)} ${n.slice(8)}`;
  }
  if (e164.startsWith("+49")) {
    const n = e164.slice(3);
    const area = n.startsWith("1") ? 3 : n.startsWith("30") || n.startsWith("40") || n.startsWith("89") ? 2 : 3;
    return `+49 ${n.slice(0, area)} ${n.slice(area)}`;
  }
  return e164;
}

/** For logs: "+491761234567" -> "+49•••••••567" (country code + last 3 digits). */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const d = phone.replace(/\D/g, "");
  if (d.length <= 5) return "•••";
  const cc = phone.trim().startsWith("+") ? `+${d.slice(0, 2)}` : d.slice(0, 1);
  return `${cc}${"•".repeat(Math.max(3, d.length - cc.replace("+", "").length - 3))}${d.slice(-3)}`;
}

/**
 * For searching stored numbers regardless of format: digits of a phone-like query without
 * leading zeros ("0176 123" -> "176123", "+49 176" -> "49176"); null when the query is not phone-like.
 */
export function phoneSearchDigits(q: string): string | null {
  if (!/^[\d\s+()\/.-]+$/.test(q)) return null;
  const d = q.replace(/\D/g, "").replace(/^0+/, "");
  return d.length >= 4 ? d : null;
}
