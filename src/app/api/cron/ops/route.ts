import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { backupBucket } from "@/lib/backup-store";
import { adminUsers } from "@/db/schema";
import { audit } from "@/lib/audit";
import { isCronRequest } from "@/lib/cron-auth";
import { getTenant } from "@/lib/data";
import { log } from "@/lib/log";
import { alertsFor, errorText, runChecks, type Alert } from "@/lib/ops";

/**
 * Health checks + alerting, called by the Worker cron every 15 minutes (see worker.ts).
 * Returns the alert emails to send; worker.ts delivers them via Cloudflare Email Routing,
 * which does not depend on Brevo (so a Brevo outage still gets reported). Recipients (`to`) are
 * the active superadmins; they must be verified destination addresses in Cloudflare Email Routing.
 * With ?digest=1 it also returns a daily summary.
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const db = getDb();
  let alerts: Alert[] = [];
  let to: string[] = [];
  try {
    const tenant = await getTenant();
    // Alert recipients: active superadmins (no address in config or code).
    to = (await db.select({ email: adminUsers.email }).from(adminUsers).where(and(eq(adminUsers.tenantId, tenant.id), eq(adminUsers.role, "superadmin"), eq(adminUsers.active, true)))).map((u) => u.email);
    const { checks, metrics } = await runChecks(db, { tenantId: tenant.id, backupBound: !!backupBucket() });
    alerts = await alertsFor(db, checks);
    const failing = checks.filter((c) => !c.ok).map((c) => c.id);
    log.info("ops checks", { failing, alerts: alerts.length, ...metrics });
    if (new URL(req.url).searchParams.get("digest") === "1") alerts.push(await digest(tenant.id, failing, metrics));
  } catch (e) {
    // The checks themselves failed (most likely the database): that is an alert in itself.
    log.error("ops checks failed", { error: e });
    alerts.push({
      subject: "🔴 Sağlık kontrolü çalışmadı (veritabanı?)",
      text: `Kontroller hata verdi: ${errorText(e)}\n\nNeon durumunu ve Hyperdrive bağlantısını kontrol edin.`,
    });
  }
  return Response.json({ ok: true, alerts, to });
}

async function digest(tenantId: string, failing: string[], m: Record<string, unknown>): Promise<Alert> {
  const db = getDb();
  const [d] = await db.execute<{ regs: number; dup: number; emails: number; email_bad: number; clicks: number; errors: number; logins: number; failed_logins: number; exports: number }>(sql`
    select
      (select count(*)::int from audit_log where tenant_id = ${tenantId} and action = 'registration.create' and created_at > now() - interval '24 hours') regs,
      (select count(*)::int from audit_log where tenant_id = ${tenantId} and action = 'registration.duplicate' and created_at > now() - interval '24 hours') dup,
      (select count(*)::int from email_messages where tenant_id = ${tenantId} and status in ('sent','delivered','opened','clicked') and created_at > now() - interval '24 hours') emails,
      (select count(*)::int from email_messages where tenant_id = ${tenantId} and status not in ('sent','delivered','opened','clicked','queued','unsubscribed') and created_at > now() - interval '24 hours') email_bad,
      (select count(*)::int from link_clicks where tenant_id = ${tenantId} and created_at > now() - interval '24 hours') clicks,
      (select count(*)::int from audit_log where level = 'error' and created_at > now() - interval '24 hours') errors,
      (select count(*)::int from audit_log where action = 'auth.login' and created_at > now() - interval '24 hours') logins,
      (select count(*)::int from audit_log where action = 'auth.login_failed' and created_at > now() - interval '24 hours') failed_logins,
      (select count(*)::int from audit_log where action = 'export.csv' and created_at > now() - interval '24 hours') exports
  `);
  await audit({ actor: { type: "system", tenantId }, action: "ops.digest", details: d });
  return {
    subject: `${failing.length ? "🟠" : "🟢"} Günlük özet: ${d.regs} yeni kayıt, ${d.errors} hata`,
    text: [
      "Son 24 saat:",
      `  Yeni kayıt: ${d.regs} (tekrar deneme: ${d.dup})`,
      `  Link tıklaması: ${d.clicks}`,
      `  Gönderilen e-posta: ${d.emails} (sorunlu: ${d.email_bad})`,
      `  Uygulama hatası: ${d.errors}`,
      `  Admin girişi: ${d.logins} (başarısız: ${d.failed_logins})`,
      `  CSV dışa aktarma: ${d.exports}`,
      "",
      "",
      "Altyapı:",
      `  Veritabanı: ${m.dbSizeMb} MB / ${m.dbStorageLimitMb} MB, bağlantı ${m.dbConnections}`,
      `  Son yedek: ${m.backupLast ?? "yok"}`,
      "",
      failing.length ? `Açık sorunlar: ${failing.join(", ")}` : "Açık sorun yok.",
    ].join("\n"),
  };
}
