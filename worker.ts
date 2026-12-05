// Custom Worker entry: OpenNext handles HTTP, we add the cron trigger for reminder emails.
// generated at build time by `opennextjs-cloudflare build`
import { default as handler } from "./.open-next/worker.js";

type Env = { APP_URL: string; CRON_SECRET?: string };

export default {
  fetch: handler.fetch,
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    if (!env.CRON_SECRET) return;
    const req = new Request(`${env.APP_URL}/api/cron/reminders`, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(handler.fetch(req, env, ctx));
  },
};
