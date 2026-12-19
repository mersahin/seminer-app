import { and, desc, eq, like, lt, or, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/db";
import { backupBucket } from "@/lib/backup-store";
import { auditLog } from "@/db/schema";
import { requireSuperadmin } from "@/lib/auth";
import { runChecks } from "@/lib/ops";
import { formatInZone } from "@/lib/time";
import { APP_VERSION, BUILT_AT } from "@/lib/version";

export const metadata = { title: "Kayıtlar" };

const PAGE = 100;

const GROUPS: Record<string, string> = {
  "": "Hepsi",
  "auth.": "Giriş / şifre",
  "seminar.": "Seminer",
  "consultant.": "Danışman",
  "registration.": "Katılımcı kaydı",
  "email.": "E-posta",
  "export.": "Dışa aktarma",
  "admin_user.": "Admin hesapları",
  "settings.": "Ayarlar",
  "system.": "Hatalar",
  "cron.": "Zamanlanmış işler",
  "backup.": "Yedek",
};

const LABELS: Record<string, string> = {
  "auth.login": "Giriş yaptı",
  "auth.login_failed": "Başarısız giriş",
  "auth.logout": "Çıkış yaptı",
  "auth.password_change": "Şifresini değiştirdi",
  "auth.password_change_failed": "Şifre değiştirme başarısız",
  "seminar.create": "Seminer oluşturdu",
  "seminar.update": "Semineri güncelledi",
  "seminar.duplicate": "Semineri kopyaladı",
  "seminar.pool_update": "Havuz ayarını değiştirdi",
  "seminar.booking_update": "Seminere özel randevu linkini değiştirdi",
  "consultant.booking_update": "Danışmanın randevu linkini değiştirdi",
  "consultant.create": "Danışman ekledi",
  "consultant.update": "Danışmanı güncelledi",
  "consultant.delete": "Danışmanı sildi/arşivledi",
  "consultant.restore": "Danışmanı geri aldı",
  "registration.create": "Yeni kayıt",
  "registration.duplicate": "Tekrar kayıt denemesi",
  "registration.reassign": "Kaydı başka danışmana atadı",
  "registration.delete": "Kaydı sildi",
  "registration.rate_limited": "Form limiti aşıldı",
  "registration.bot_blocked": "Bot engellendi",
  "email.resend": "E-postayı tekrar gönderdi",
  "export.csv": "CSV dışa aktardı",
  "admin_user.create": "Admin oluşturdu",
  "admin_user.password_reset": "Admin şifresini sıfırladı",
  "admin_user.activate": "Admini aktifleştirdi",
  "admin_user.deactivate": "Admini pasifleştirdi",
  "settings.update": "Ayarları güncelledi",
  "system.error": "Uygulama hatası",
  "cron.reminders": "Hatırlatma/temizlik işi",
  "backup.created": "Yedek alındı",
  "backup.failed": "Yedek alınamadı",
  "export.backup": "Yedek dosyası indirdi",
  "ops.digest": "Günlük özet",
};

export default async function LogsPage({ searchParams }: PageProps<"/admin/logs">) {
  const me = await requireSuperadmin();
  const sp = await searchParams;
  const group = typeof sp.g === "string" && sp.g in GROUPS ? sp.g : "";
  const level = sp.level === "warn" || sp.level === "error" ? sp.level : "";
  const before = typeof sp.before === "string" ? Number(sp.before) : 0;
  const db = getDb();

  const where: SQL[] = [or(eq(auditLog.tenantId, me.tenantId), sql`${auditLog.tenantId} is null`)!];
  if (group) where.push(like(auditLog.action, `${group}%`));
  if (level === "error") where.push(eq(auditLog.level, "error"));
  if (level === "warn") where.push(sql`${auditLog.level} in ('warn','error')`);
  if (before) where.push(lt(auditLog.id, before));
  const rows = await db.select().from(auditLog).where(and(...where)).orderBy(desc(auditLog.id)).limit(PAGE);

  let status: Awaited<ReturnType<typeof runChecks>> | null = null;
  let statusError = "";
  try {
    status = await runChecks(db, { tenantId: me.tenantId, backupBound: !!backupBucket() });
  } catch (e) {
    statusError = e instanceof Error ? e.message : String(e);
  }
  const failing = status?.checks.filter((c) => !c.ok) ?? [];
  const m = status?.metrics as { dbMs?: number; cronLastRun?: string | null; backupLast?: string | null; errors15m?: number; emails1h?: { sent: number; failed: number; bounced: number } } | undefined;
  const qs = (o: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ g: group, level, ...o }).filter(([, v]) => v)).toString();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Sistem durumu ve kayıtlar</h1>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusError || failing.some((c) => c.severity === "critical") ? "bg-red-100 text-red-700" : failing.length ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
            {statusError ? "Kontrol çalışmadı" : failing.length ? `${failing.length} sorun` : "Her şey yolunda"}
          </span>
          <span className="text-xs text-zinc-500">Sürüm {APP_VERSION}{BUILT_AT && ` · ${formatInZone(new Date(BUILT_AT), "Europe/Berlin")}`}</span>
        </div>
        {statusError && <p className="text-sm text-red-700">{statusError}</p>}
        {failing.length > 0 && (
          <ul className="space-y-1 text-sm">
            {failing.map((c) => (
              <li key={c.id} className={c.severity === "critical" ? "text-red-700" : "text-amber-800"}>
                <strong>{c.title}</strong> — <span className="whitespace-pre-line">{c.detail}</span>
              </li>
            ))}
          </ul>
        )}
        {m && (
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <Stat label="Veritabanı" value={`${m.dbMs} ms`} />
            <Stat label="Son cron" value={m.cronLastRun ? formatInZone(new Date(m.cronLastRun), "Europe/Berlin") : "—"} />
            <Stat label="Son yedek" value={m.backupLast ? formatInZone(new Date(m.backupLast), "Europe/Berlin") : "—"} />
            <Stat label="Hata (15 dk)" value={String(m.errors15m ?? 0)} />
            <Stat label="E-posta (1 sa)" value={m.emails1h ? `${m.emails1h.sent} gitti · ${m.emails1h.failed + m.emails1h.bounced} sorun` : "—"} />
          </dl>
        )}
        <p className="text-xs text-zinc-500">
          Kontroller 15 dakikada bir otomatik çalışır; sorun olursa yöneticiye e-posta gider, her sabah günlük özet gelir. Ayrıntılı teknik loglar Cloudflare &gt; Workers &gt; Logs altında.
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {Object.entries(GROUPS).map(([k, label]) => (
            <Link key={k} href={qs({ g: k, before: "" })} className={`rounded-full border px-3 py-1 ${k === group ? "border-ink bg-ink text-cream" : "border-zinc-300 bg-white"}`}>
              {label}
            </Link>
          ))}
          <Link href={qs({ level: level ? "" : "warn", before: "" })} className={`rounded-full border px-3 py-1 ${level ? "border-red-600 bg-red-600 text-white" : "border-zinc-300 bg-white"}`}>
            Sadece uyarı/hata
          </Link>
        </div>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-500">
              <tr>
                <th className="p-3">Zaman</th>
                <th className="p-3">Kim</th>
                <th className="p-3">Ne</th>
                <th className="p-3">Ayrıntı</th>
                <th className="p-3">Kaynak</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-t border-zinc-100 align-top ${r.level === "error" ? "bg-red-50" : r.level === "warn" ? "bg-amber-50/60" : ""}`}>
                  <td className="whitespace-nowrap p-3">{formatInZone(r.createdAt, "Europe/Berlin")}</td>
                  <td className="p-3">{r.actorLabel ?? { public: "Ziyaretçi", system: "Sistem", webhook: "Webhook", admin: "Admin" }[r.actorType]}</td>
                  <td className="p-3">
                    <div className="font-medium">{LABELS[r.action] ?? r.action}</div>
                    {r.entityType && <div className="text-xs text-zinc-500">{entityLink(r.entityType, r.entityId)}</div>}
                  </td>
                  <td className="max-w-md p-3 text-xs text-zinc-600">
                    {Object.entries(r.details).map(([k, v]) => (
                      <div key={k} className="[overflow-wrap:anywhere]">
                        <span className="text-zinc-400">{k}:</span> {typeof v === "object" ? JSON.stringify(v) : String(v)}
                      </div>
                    ))}
                  </td>
                  <td className="p-3 text-xs text-zinc-500">
                    {r.country}
                    {r.ipHash && <div title="IP adresi saklanmaz; aylık değişen anahtarla özetlenmiş hali">#{r.ipHash.slice(0, 6)}</div>}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-zinc-500">Kayıt yok</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {rows.length === PAGE && (
          <Link href={qs({ before: String(rows[rows.length - 1].id) })} className="inline-block text-sm underline">
            Daha eski kayıtlar →
          </Link>
        )}
        <p className="text-xs text-zinc-500">DSGVO: katılımcı e-postaları maskelenir, IP adresleri saklanmaz. Kayıtlar 12 ay sonra otomatik silinir.</p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function entityLink(type: string, id: string | null) {
  if (!id) return type;
  if (type === "seminar") return <Link className="underline" href={`/admin/seminars/${id}`}>seminer</Link>;
  if (type === "consultant") return <Link className="underline" href={`/admin/consultants/${id}`}>danışman</Link>;
  return `${type} ${id.slice(0, 8)}`;
}
