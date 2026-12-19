/**
 * One-time setup of the Calendly webhook (lib/calendly.ts). Needs a Calendly Standard plan or higher and a
 * personal access token (Calendly > Integrations > API & Webhooks) of an organization owner/admin.
 *
 *   CALENDLY_TOKEN=... APP_URL=https://seminer.almanyada-emlak.com npx tsx scripts/calendly-webhook.ts
 *
 * Creates an organization-wide subscription for invitee.created / invitee.canceled pointing at
 * {APP_URL}/api/calendly/webhook with a freshly generated signing key, then prints the command that stores
 * the key as the Worker secret. Re-running lists existing subscriptions instead of creating a duplicate.
 */
import { randomBytes } from "node:crypto";

const token = process.env.CALENDLY_TOKEN;
const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
if (!token || !appUrl) throw new Error("CALENDLY_TOKEN and APP_URL are required");
const api = async (path: string, init?: RequestInit) => {
  const res = await fetch(`https://api.calendly.com${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
  return body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
};

async function main() {
  const me = await api("/users/me");
  const organization: string = me.resource.current_organization;
  const url = `${appUrl}/api/calendly/webhook`;
  const existing = await api(`/webhook_subscriptions?organization=${encodeURIComponent(organization)}&scope=organization`);
  const same = (existing.collection as { callback_url: string; state: string }[]).filter((w) => w.callback_url === url);
  if (same.length) {
    console.log(`A subscription for ${url} already exists (${same.map((w) => w.state).join(", ")}). Delete it in Calendly first to rotate the key.`);
    return;
  }
  const signingKey = randomBytes(32).toString("hex");
  await api("/webhook_subscriptions", {
    method: "POST",
    body: JSON.stringify({ url, events: ["invitee.created", "invitee.canceled"], organization, scope: "organization", signing_key: signingKey }),
  });
  console.log(`Webhook created for ${url}.\nStore the signing key as a Worker secret:\n\n  echo '${signingKey}' | npx wrangler secret put CALENDLY_WEBHOOK_SIGNING_KEY\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
