import { headers } from "next/headers";
import { getEnv } from "./env";

/** Verifies a Cloudflare Turnstile token. Passes when Turnstile is not configured (local, tests). */
export async function verifyTurnstile(token: string | null): Promise<boolean> {
  const secret = getEnv().TURNSTILE_SECRET;
  if (!secret) return true;
  if (!token) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  const ip = (await headers()).get("cf-connecting-ip");
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return true; // fail open: Cloudflare outage must not block registrations; rate limit + honeypot still apply
  }
}
