/**
 * TOTP two-factor authentication (RFC 6238, SHA-1, 6 digits, 30 s) with WebCrypto only,
 * so it runs the same on Cloudflare Workers and in Node. Works with Google Authenticator,
 * Microsoft Authenticator, 1Password, Authy, Apple Passwords etc.
 */
import qrcode from "qrcode-generator";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;
const DIGITS = 6;
/** Accept the previous and the next code too (phone clocks drift). */
const WINDOW = 1;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("invalid base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** 160-bit random secret, base32 (32 chars). */
export function generateSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

export async function codeForStep(secret: string, step: number): Promise<string> {
  const counter = new Uint8Array(8);
  let n = step;
  for (let i = 7; i >= 0; i--) {
    counter[i] = n & 255;
    n = Math.floor(n / 256);
  }
  const key = await crypto.subtle.importKey("raw", base32Decode(secret) as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const off = mac[mac.length - 1] & 15;
  const bin = ((mac[off] & 127) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, "0");
}

/**
 * Checks a 6-digit code against the steps around `now`. Returns the matched step, or null.
 * A step at or before `lastStep` is refused, so each code works once.
 */
export async function verifyTotp(secret: string, code: string, now = Date.now(), lastStep: number | null = null): Promise<number | null> {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const cur = stepAt(now);
  for (let d = -WINDOW; d <= WINDOW; d++) {
    const step = cur + d;
    if (lastStep != null && step <= lastStep) continue;
    if ((await codeForStep(secret, step)) === c) return step;
  }
  return null;
}

export function otpauthUri(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

/** QR code of the otpauth URI as an inline SVG string (black on white). */
export function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true });
}

// ---------- recovery codes ----------

const RC_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Ten one-time codes like "k7mq-x3pa-2hrt", shown once; only their hashes are stored. */
export function generateRecoveryCodes(n = 10): string[] {
  return Array.from({ length: n }, () => {
    const b = crypto.getRandomValues(new Uint8Array(12));
    const s = Array.from(b, (x) => RC_ALPHABET[x % RC_ALPHABET.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
  });
}

export const normalizeRecoveryCode = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function hashRecoveryCode(code: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeRecoveryCode(code)));
  return Buffer.from(new Uint8Array(d)).toString("hex");
}

/** Looks like a recovery code (12 letters/digits) rather than a 6-digit TOTP code. */
export const isRecoveryCodeShape = (c: string) => normalizeRecoveryCode(c).length === 12;
