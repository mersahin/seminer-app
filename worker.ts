// Custom Worker entry: OpenNext handles HTTP; we add cron jobs (reminders, ops checks, backups)
// and alert emails via Cloudflare Email Routing (independent of Brevo).
import { EmailMessage } from "cloudflare:email";
// generated at build time by `opennextjs-cloudflare build`
import { default as handler } from "./.open-next/worker.js";

type SendEmail = { send(m: EmailMessage): Promise<void> };
type R2 = {
  put(key: string, value: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  list(opts?: { prefix?: string; limit?: number; cursor?: string }): Promise<{ objects: { key: string; uploaded: Date }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
};
type KV = { get(key: string, type: "json"): Promise<unknown>; put(key: string, value: string): Promise<void> };
type Env = {
  APP_URL: string;
  CRON_SECRET?: string;
  ALERT_FROM?: string;
  TEST_ENV?: string;
  ALERTS?: SendEmail;
  BACKUP_BUCKET?: R2;
  /** Shared with the seminer-uptime Worker: we publish the alert recipients there ("alert_to"). */
  UPTIME_STATE?: KV;
};
type Ctx = { waitUntil(p: Promise<unknown>): void };
type Alert = { subject: string; text: string };

const BACKUP_KEEP_DAYS = 30;

function log(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, msg, ts: new Date().toISOString(), app: "seminer-app", ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Minimal RFC 5322 message, UTF-8 subject and body (base64). */
function mime(from: string, to: string, subject: string, text: string) {
  const domain = from.split("@")[1] ?? "localhost";
  const body = b64(text).replace(/.{76}/g, "$&\r\n");
  return [
    `From: Seminer Monitor <${from}>`,
    `To: <${to}>`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

/** Last known recipients (used when the app/DB cannot tell us, e.g. during an outage). */
async function knownRecipients(env: Env): Promise<string[]> {
  try {
    return ((await env.UPTIME_STATE?.get("alert_to", "json")) as string[] | null) ?? [];
  } catch {
    return [];
  }
}

export async function sendAlert(env: Env, a: Alert, recipients?: string[]) {
  const to = recipients?.length ? recipients : await knownRecipients(env);
  const from = env.ALERT_FROM;
  if (!env.ALERTS || !from || !to.length) {
    log("error", "alert not sent (no ALERTS binding / ALERT_FROM / recipients)", { subject: a.subject });
    return;
  }
  for (const addr of to) {
    try {
      await env.ALERTS.send(new EmailMessage(from, addr, mime(from, addr, a.subject, a.text)));
      log("info", "alert sent", { subject: a.subject });
    } catch (e) {
      log("error", "alert send failed", { subject: a.subject, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function internal(env: Env, ctx: Ctx, path: string, init: RequestInit = {}) {
  const req = new Request(`${env.APP_URL}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.CRON_SECRET}`, "content-type": "application/json", ...(init.headers ?? {}) },
  });
  return handler.fetch(req, env, ctx) as Promise<Response>;
}

async function runOps(env: Env, ctx: Ctx, digest: boolean) {
  try {
    const res = await internal(env, ctx, `/api/cron/ops${digest ? "?digest=1" : ""}`);
    if (!res.ok) throw new Error(`ops endpoint ${res.status}`);
    const { alerts, to } = (await res.json()) as { alerts: Alert[]; to: string[] };
    if (to?.length && env.UPTIME_STATE && env.TEST_ENV !== "1") await env.UPTIME_STATE.put("alert_to", JSON.stringify(to));
    for (const a of alerts) await sendAlert(env, a, to);
  } catch (e) {
    log("error", "ops run failed", { error: e instanceof Error ? e.message : String(e) });
    await sendAlert(env, { subject: "🔴 Uygulama sağlık kontrolüne cevap vermiyor", text: `/api/cron/ops çağrısı başarısız: ${e instanceof Error ? e.message : String(e)}\n\nOrtam: ${env.APP_URL}` });
  }
}

async function runBackup(env: Env, ctx: Ctx) {
  if (!env.BACKUP_BUCKET) return;
  try {
    const res = await internal(env, ctx, "/api/cron/backup");
    if (!res.ok) throw new Error(`backup endpoint ${res.status}`);
    const json = await res.text();
    const counts = JSON.parse(res.headers.get("x-backup-counts") ?? "{}");
    const key = `db/${new Date().toISOString().slice(0, 10)}.json`;
    await env.BACKUP_BUCKET.put(key, json, { httpMetadata: { contentType: "application/json" } });
    // Retention: keep the last BACKUP_KEEP_DAYS daily snapshots.
    const cutoff = Date.now() - BACKUP_KEEP_DAYS * 86_400_000;
    const old: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.BACKUP_BUCKET.list({ prefix: "db/", cursor });
      for (const o of page.objects) if (new Date(o.uploaded).getTime() < cutoff) old.push(o.key);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    if (old.length) await env.BACKUP_BUCKET.delete(old);
    await internal(env, ctx, "/api/cron/backup", { method: "POST", body: JSON.stringify({ key, bytes: json.length, counts, deleted: old.length }) });
  } catch (e) {
    log("error", "backup failed", { error: e instanceof Error ? e.message : String(e) });
    await sendAlert(env, { subject: "🟠 Gece yedeği alınamadı", text: `${e instanceof Error ? e.message : String(e)}\n\nOrtam: ${env.APP_URL}` });
  }
}

export default {
  fetch: handler.fetch,
  async scheduled(event: { cron: string }, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET) return;
    const daily = event.cron === "0 5 * * *"; // 06:00/07:00 Berlin
    if (daily) {
      ctx.waitUntil(Promise.all([runBackup(env, ctx), runOps(env, ctx, true)]));
      return;
    }
    ctx.waitUntil(
      (async () => {
        const res = await internal(env, ctx, "/api/cron/reminders");
        if (!res.ok) log("error", "reminders cron failed", { status: res.status });
        await runOps(env, ctx, false);
      })(),
    );
  },
};
