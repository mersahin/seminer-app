/** Data-minimisation helpers for logs (DSGVO Art. 5(1)(c)). */

/** "mehmet.yilmaz@gmail.com" -> "m***z@g***.com" */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  const m = (s: string) => (s.length <= 2 ? `${s[0] ?? ""}***` : `${s[0]}***${s[s.length - 1]}`);
  return `${m(local)}@${host[0] ?? ""}***${tld}`;
}

const enc = new TextEncoder();

/**
 * Keyed, truncated hash of an IP address. Lets us see "same source tried 20 logins"
 * without storing the IP itself. Key rotates monthly, so hashes cannot be linked across months.
 */
export async function hashIp(ip: string | null | undefined, secret: string | undefined, now = new Date()): Promise<string | null> {
  if (!ip || !secret) return null;
  const month = now.toISOString().slice(0, 7);
  const key = await crypto.subtle.importKey("raw", enc.encode(`${secret}:${month}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(ip)));
  return Array.from(sig.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Replace any email address inside free text (error messages etc.). */
export function scrubText(s: string): string {
  return s.replace(EMAIL_RE, (m) => maskEmail(m) ?? "***");
}
