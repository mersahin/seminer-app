const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export function randomToken(length = 22): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

const CONS = "bdfgkmnprstvyz"; // no c/h/j/l/q/w/x: easy to say, hard to confuse
const VOW = "aeiou";
const DIG = "23456789"; // no 0/1

function pickFrom(set: string, b: number) {
  return set[b % set.length];
}

/**
 * Short, pronounceable personal-link code like "kemar7" (CVCVC + digit, ~686k combinations).
 * Safe because the personal page shows no personal data and /j is rate limited per IP.
 */
export function personalCode(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return pickFrom(CONS, b[0]) + pickFrom(VOW, b[1]) + pickFrom(CONS, b[2]) + pickFrom(VOW, b[3]) + pickFrom(CONS, b[4]) + pickFrom(DIG, b[5]);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function slugify(input: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", ä: "ae", ß: "ss" };
  return input
    .replace(/İ/g, "i")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[çğıöşüäß]/g, (c) => map[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
