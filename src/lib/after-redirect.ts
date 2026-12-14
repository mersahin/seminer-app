import { waLink, waNumber } from "./whatsapp";

/**
 * Stage 4 of every seminar link (after the post-seminar booking window): a WhatsApp chat with the office,
 * or any URL. The admin enters either a phone number or a link; a phone number (or a wa.me link without
 * its own text) opens WhatsApp with a prefilled message saying which seminar and consultant the person
 * came through, so the office can hand them to the right consultant. The person decides whether to send it.
 */
export type AfterContext = {
  locale: string;
  title: string;
  /** Consultant the visitor belongs to (own link, registration, or referral link). null = none / deleted. */
  consultantName: string | null;
  /** Registered visitors only. */
  firstName?: string | null;
  lastName?: string | null;
  /** Personal link code, so the office can find the registration. */
  code?: string | null;
};

/** Text in the WhatsApp message box. Brand rule: no company name here. */
export function afterMessage(c: AfterContext): string {
  const name = [c.firstName, c.lastName].filter(Boolean).join(" ").trim();
  if (c.locale === "de") {
    const parts = [name ? `Hallo, ich bin ${name}.` : "Hallo,"];
    parts.push(name ? `Ich war zum Seminar „${c.title}“ angemeldet` : `ich komme vom Seminar „${c.title}“`);
    const extra = [c.consultantName ? `Berater: ${c.consultantName}` : null, c.code ? `Code: ${c.code}` : null].filter(Boolean);
    return `${parts.join(" ")}${extra.length ? ` (${extra.join(", ")})` : ""} und hätte gern weitere Informationen.`;
  }
  const head = name ? `Merhaba, ben ${name}. "${c.title}" seminerine kayıtlıydım` : `Merhaba, "${c.title}" seminerinden geliyorum`;
  const extra = [c.consultantName ? `danışman: ${c.consultantName}` : null, c.code ? `kod: ${c.code}` : null].filter(Boolean);
  return `${head}${extra.length ? ` (${extra.join(", ")})` : ""}. Bilgi almak istiyorum.`;
}

const isWhatsAppHost = (h: string) => h === "wa.me" || h === "api.whatsapp.com" || h === "web.whatsapp.com";

/** Validate admin input: a WhatsApp number or an http(s) link. Returns the value to store, or an error text. */
export function parseAfterRedirect(raw: string): { value: string | null } | { error: string } {
  const v = raw.trim();
  if (!v) return { value: null };
  if (/^https?:\/\//i.test(v)) {
    try {
      new URL(v);
      return { value: v };
    } catch {
      return { error: `Geçersiz link: ${v}` };
    }
  }
  if (/^[+\d][\d\s()/.-]*$/.test(v) && waNumber(v)) return { value: v };
  return { error: `Seminer sonrası yönlendirme: WhatsApp numarası (ör. +49 176 1234567) ya da https:// ile başlayan bir link girin. Girilen: ${v}` };
}

/** Final URL for stage 4, or null when nothing usable is set. */
export function afterRedirectUrl(raw: string | null | undefined, c: AfterContext): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      return null;
    }
    if (isWhatsAppHost(u.hostname.toLowerCase()) && !u.searchParams.get("text")) {
      u.searchParams.set("text", afterMessage(c));
      return u.toString();
    }
    return v;
  }
  const n = waNumber(v);
  return n ? waLink(n, afterMessage(c)) : null;
}

/** Human-readable label of the stored value for the admin panel. */
export function describeAfterRedirect(raw: string | null | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const n = waNumber(v);
  return n ? `WhatsApp +${n} (hazır mesajla)` : null;
}
