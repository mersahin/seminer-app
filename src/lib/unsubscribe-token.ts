/** Signed unsubscribe links (server only): registration id + HMAC, never the address itself. */
import { createHmac, timingSafeEqual } from "node:crypto";

const sig = (secret: string, id: string) => createHmac("sha256", secret).update(`unsub:${id}`).digest("base64url").slice(0, 22);

export function unsubscribeToken(secret: string, registrationId: string): string {
  return `${registrationId}.${sig(secret, registrationId)}`;
}

/** Registration id from a token, or null when the signature does not match. */
export function verifyUnsubscribeToken(secret: string, token: string): string | null {
  const [id, s] = token.split(".");
  if (!id || !s || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const want = Buffer.from(sig(secret, id));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** Secret for unsubscribe links: AUTH_SECRET, or a fixed dev value outside production. */
export function unsubscribeSecret(authSecret: string | undefined): string {
  if (authSecret && authSecret.length >= 32) return authSecret;
  if (process.env.NODE_ENV === "production" && !process.env.E2E) throw new Error("AUTH_SECRET must be set (>= 32 chars)");
  return "dev-only-unsubscribe-secret-not-for-production";
}
