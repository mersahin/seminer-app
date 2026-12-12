import { and, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { opsState } from "@/db/schema";
import { getEnv } from "./env";
import { smtp2goShare, smtp2goUsage } from "./smtp2go-quota";
import { APP_VERSION } from "./version";

/** Ops state helpers (heartbeats, alert de-dup, last backup). */
export async function setState(db: DB, key: string, value: Record<string, unknown>) {
  await db
    .insert(opsState)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: opsState.key, set: { value, updatedAt: new Date() } });
}

export async function getState(db: DB, key: string) {
  const [row] = await db.select().from(opsState).where(eq(opsState.key, key)).limit(1);
  return row ?? null;
}

/** Readable one-line reason. Drizzle wraps DB errors as "Failed query: <sql>": the real reason is in cause. */
export function errorText(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = e.cause instanceof Error ? e.cause.message : "";
  const head = e.message.split("\n")[0];
  return (cause ? `${cause} (${head.slice(0, 120)})` : head).slice(0, 300);
}

export type Check = {
  id: string;
  ok: boolean;
  severity: "critical" | "warning";
  title: string;
  detail: string;
};

const MIN = 60_000;

/** Every check the system knows about. Used by the cron alerting and the admin status panel. */
export async function runChecks(db: DB, opts: { tenantId: string; now?: Date; backupBound?: boolean }): Promise<{ checks: Check[]; metrics: Record<string, unknown> }> {
  const now = opts.now ?? new Date();
  const env = getEnv();
  const checks: Check[] = [];
  const metrics: Record<string, unknown> = { version: APP_VERSION, testEnv: env.TEST_ENV === "1" };

  // 1. Database
  const t0 = Date.now();
  await db.execute(sql`select 1`);
  const dbMs = Date.now() - t0;
  metrics.dbMs = dbMs;
  checks.push({ id: "db.slow", ok: dbMs < 2000, severity: "warning", title: "Veritabanı yavaş", detail: `select 1 ${dbMs} ms sürdü` });

  // 1b. Database capacity. Neon plan limits (free: 0.5 GB storage per project) and connections.
  // Set NEON_STORAGE_LIMIT_MB to the plan's limit after an upgrade.
  const [cap] = await db.execute<{ size: string; conns: number; maxc: number }>(sql`
    select pg_database_size(current_database())::text as size,
      (select count(*)::int from pg_stat_activity where datname = current_database()) as conns,
      current_setting('max_connections')::int as maxc
  `);
  const sizeMb = Number(cap.size) / 1024 / 1024;
  const limitMb = Number(env.NEON_STORAGE_LIMIT_MB ?? "512") || 512;
  metrics.dbSizeMb = Math.round(sizeMb * 10) / 10;
  metrics.dbStorageLimitMb = limitMb;
  metrics.dbConnections = `${cap.conns}/${cap.maxc}`;
  checks.push({
    id: "db.storage",
    ok: sizeMb < limitMb * 0.8,
    severity: sizeMb >= limitMb * 0.95 ? "critical" : "warning",
    title: "Veritabanı depolama limiti dolmak üzere",
    detail: `Veritabanı ${sizeMb.toFixed(0)} MB / ${limitMb} MB (%${Math.round((sizeMb / limitMb) * 100)}). Limit dolunca Neon yazmayı durdurur ve yeni kayıt alınamaz. Neon'da plan yükseltin, sonra NEON_STORAGE_LIMIT_MB değerini güncelleyin.`,
  });
  checks.push({
    id: "db.connections",
    ok: cap.conns < cap.maxc * 0.8,
    severity: "warning",
    title: "Veritabanı bağlantıları dolmak üzere",
    detail: `Açık bağlantı ${cap.conns} / ${cap.maxc}.`,
  });

  // 2. Cron heartbeat (reminder emails + retention). Only meaningful where the cron is configured.
  if (env.CRON_SECRET && env.TEST_ENV !== "1") {
    const hb = await getState(db, "cron.reminders");
    const age = hb ? now.getTime() - hb.updatedAt.getTime() : Infinity;
    metrics.cronLastRun = hb?.updatedAt.toISOString() ?? null;
    checks.push({
      id: "cron.stale",
      ok: age < 40 * MIN,
      severity: "critical",
      title: "Hatırlatma cron'u çalışmıyor",
      detail: hb ? `Son çalışma ${Math.round(age / MIN)} dk önce` : "Hiç çalışmamış",
    });
  }

  // 3. Email delivery problems in the last hour
  const [mail] = await db.execute<{ failed: number; bounced: number; sent: number; skipped: number }>(sql`
    select
      count(*) filter (where status = 'failed')::int failed,
      count(*) filter (where status in ('hard_bounce','blocked','spam','invalid_email','error'))::int bounced,
      count(*) filter (where status in ('sent','delivered','opened','clicked'))::int sent,
      count(*) filter (where status = 'skipped')::int skipped
    from email_messages where tenant_id = ${opts.tenantId} and created_at > ${new Date(now.getTime() - 60 * MIN).toISOString()}::timestamptz
  `);
  metrics.emails1h = mail;
  checks.push({
    id: "email.failed",
    ok: mail.failed === 0,
    severity: "critical",
    title: "E-posta gönderimi başarısız",
    detail: `Son 1 saatte ${mail.failed} e-posta gönderilemedi (e-posta servisi hata verdi). Admin > Gönderilen e-postalar'da ayrıntı.`,
  });
  checks.push({
    id: "email.bounced",
    ok: mail.bounced < 3,
    severity: "warning",
    title: "E-postalar geri dönüyor",
    detail: `Son 1 saatte ${mail.bounced} bounce/blok/spam bildirimi.`,
  });
  if (env.TEST_ENV !== "1") {
    checks.push({
      id: "email.not_configured",
      ok: !!env.BREVO_API_KEY,
      severity: "critical",
      title: "E-posta gönderimi kapalı",
      detail: "BREVO_API_KEY tanımlı değil, kayıt e-postaları gitmiyor.",
    });
  }

  // 3b. SMTP2GO plan limit (Admin > Ayarlar; default Starter 10000/month, no daily cap). SMTP2GO mails its own 80 % notice only to
  // the account login; this one reaches the admins and says what happens next.
  if (env.MAIL_PROVIDER === "smtp2go" && env.TEST_ENV !== "1") {
    // One broken optional check must not blind all the others: report it as its own finding.
    try {
      const u = await smtp2goUsage(db, now, env);
      const share = smtp2goShare(u);
      metrics.smtp2go = u;
      const parts = [
        u.monthlyLimit > 0 ? `son 30 gün ${u.month}/${u.monthlyLimit}` : `son 30 gün ${u.month}`,
        u.dailyLimit > 0 ? `son 24 saat ${u.day}/${u.dailyLimit}` : null,
      ].filter(Boolean);
      checks.push({
        id: "email.smtp2go_quota",
        ok: share < 0.8,
        severity: share >= 0.95 ? "critical" : "warning",
        title: "SMTP2GO gönderim limiti dolmak üzere",
        detail: `SMTP2GO kullanımı: ${parts.join(", ")} (%${Math.round(share * 100)}). Limite 5 e-posta kala gönderim otomatik olarak Brevo'ya geçer (Brevo linkleri Outlook'ta spam'e düşebilir). Paket yükseltildiyse limitleri Ayarlar > SMTP2GO paket limitleri bölümünden güncelleyin.`,
      });
    } catch (e) {
      checks.push({ id: "check.smtp2go_quota", ok: false, severity: "warning", title: "SMTP2GO limit kontrolü çalışmadı", detail: errorText(e) });
    }
  }

  // 4. Application errors in the last 15 minutes
  const errs = await db.execute<{ msg: string; n: number }>(sql`
    select coalesce(details->>'message', action) msg, count(*)::int n
    from audit_log where level = 'error' and created_at > ${new Date(now.getTime() - 15 * MIN).toISOString()}::timestamptz
    group by 1 order by 2 desc limit 5
  `);
  const errCount = errs.reduce((a, r) => a + r.n, 0);
  metrics.errors15m = errCount;
  checks.push({
    id: "app.errors",
    ok: errCount < 3,
    severity: errCount >= 10 ? "critical" : "warning",
    title: "Uygulamada hatalar",
    detail: `Son 15 dakikada ${errCount} hata:\n${errs.map((e) => `  ${e.n}× ${e.msg}`).join("\n")}`,
  });

  // 5. Brute force on admin login
  const [lf] = await db.execute<{ n: number }>(sql`
    select count(*)::int n from audit_log where action = 'auth.login_failed' and created_at > ${new Date(now.getTime() - 15 * MIN).toISOString()}::timestamptz
  `);
  checks.push({
    id: "auth.bruteforce",
    ok: lf.n < 10,
    severity: "warning",
    title: "Çok sayıda başarısız admin girişi",
    detail: `Son 15 dakikada ${lf.n} başarısız giriş denemesi.`,
  });

  // 6. Upcoming published seminars (next 24h) must have a meeting link and a booking link
  const soon = await db.execute<{ id: string; title: string; starts_at: string; meeting_url: string; has_booking: boolean }>(sql`
    select s.id, s.title, s.starts_at, s.meeting_url,
      (coalesce(s.default_booking_url, '') <> '' or coalesce(t.default_booking_url, '') <> '') has_booking
    from seminars s join tenants t on t.id = s.tenant_id
    where s.tenant_id = ${opts.tenantId} and s.status = 'published'
      and s.starts_at between ${now.toISOString()}::timestamptz and ${new Date(now.getTime() + 24 * 60 * MIN).toISOString()}::timestamptz
  `);
  for (const s of soon) {
    checks.push({
      id: `seminar.no_meeting:${s.id}`,
      ok: !!s.meeting_url,
      severity: "critical",
      title: `Seminerde toplantı linki yok: ${s.title}`,
      detail: `${s.title} 24 saat içinde başlıyor ama toplantı (Zoom/Meet) linki girilmemiş. Linkler katılımcıyı toplantıya yönlendiremez.`,
    });
    checks.push({
      id: `seminar.no_booking:${s.id}`,
      ok: s.has_booking,
      severity: "warning",
      title: `Varsayılan randevu linki yok: ${s.title}`,
      detail: "Randevu linki olmayan danışmanların katılımcıları seminer sonrası yönlendirilemez.",
    });
  }

  // 7. Backups (only where a bucket is bound)
  // 7. Backups (every 4 h to R2, see backup-store.ts). Production must have them.
  const bk = await getState(db, "backup.last");
  metrics.backupLast = bk?.updatedAt.toISOString() ?? null;
  const isProd = !!env.CRON_SECRET && env.TEST_ENV !== "1";
  if (isProd) {
    const bound = !!opts.backupBound;
    checks.push({
      id: "backup.disabled",
      ok: bound,
      severity: "critical",
      title: "Veritabanı yedeği kapalı",
      detail: "R2 yedek deposu (BACKUP_BUCKET) bağlı değil: otomatik yedek alınmıyor. Neon'un kısa süreli geri dönüşü dışında kopya yok.",
    });
    if (bound) {
      const age = bk ? now.getTime() - bk.updatedAt.getTime() : Infinity;
      checks.push({
        id: "backup.stale",
        ok: age < 9 * 60 * MIN,
        // No backup yet right after a deploy is expected (next 4-hourly slot): warning only.
        severity: bk && age > 26 * 60 * MIN ? "critical" : "warning",
        title: "Veritabanı yedeği gecikti",
        detail: bk ? `Son başarılı yedek ${Math.round(age / (60 * MIN))} saat önce (normalde 4 saatte bir).` : "Henüz hiç başarılı yedek yok.",
      });
    }
  }

  return { checks, metrics };
}

export type Alert = { subject: string; text: string };

const REPEAT_MS = 6 * 60 * MIN;

/** Turns failing/recovered checks into alert emails, de-duplicated (repeat at most every 6 hours). */
export async function alertsFor(db: DB, checks: Check[], now = new Date()): Promise<Alert[]> {
  const prefix = getEnv().TEST_ENV === "1" ? "[TEST] " : "";
  const app = getEnv().APP_URL;
  const alerts: Alert[] = [];
  const active = await db.select().from(opsState).where(sql`${opsState.key} like 'alert:%'`);
  const activeIds = new Set(active.map((a) => a.key.slice(6)));
  for (const c of checks) {
    const key = `alert:${c.id}`;
    const prev = active.find((a) => a.key === key);
    if (!c.ok) {
      const last = prev ? Number(prev.value.lastSentAt ?? 0) : 0;
      if (now.getTime() - last >= REPEAT_MS) {
        alerts.push({
          subject: `${prefix}${c.severity === "critical" ? "🔴" : "🟠"} ${c.title}`,
          text: `${c.detail}\n\nOrtam: ${app}\nZaman: ${now.toISOString()}\nDurum paneli: ${app}/admin/logs\n\nSorun sürerse 6 saatte bir tekrar hatırlatılır; düzelince ayrıca haber verilir.`,
        });
        await setState(db, key, { firstAt: prev?.value.firstAt ?? now.getTime(), lastSentAt: now.getTime(), title: c.title, severity: c.severity, detail: c.detail.slice(0, 300) });
      }
    } else if (prev) {
      alerts.push({ subject: `${prefix}✅ Düzeldi: ${String(prev.value.title ?? c.title)}`, text: `Sorun giderildi.\n\nOrtam: ${app}\nZaman: ${now.toISOString()}` });
      await db.delete(opsState).where(and(eq(opsState.key, key)));
    }
    activeIds.delete(c.id);
  }
  // Checks that disappeared (e.g. seminar no longer in the 24h window) count as resolved, silently.
  for (const id of activeIds) await db.delete(opsState).where(eq(opsState.key, `alert:${id}`));
  return alerts;
}

/** Problems currently alerted on (written by the 15-minute ops run). Cheap: one indexed query. */
export async function activeAlerts(db: DB) {
  const rows = await db.select().from(opsState).where(sql`${opsState.key} like 'alert:%'`);
  return rows.map((r) => ({
    id: r.key.slice(6),
    title: String(r.value.title ?? r.key),
    severity: (r.value.severity === "warning" ? "warning" : "critical") as "warning" | "critical",
    since: new Date(Number(r.value.firstAt ?? r.updatedAt.getTime())),
  }));
}

/** Drop open alerts whose cause is known to be fixed (e.g. after a successful backup). */
export async function clearAlerts(db: DB, ids: string[]) {
  for (const id of ids) await db.delete(opsState).where(eq(opsState.key, `alert:${id}`));
}
