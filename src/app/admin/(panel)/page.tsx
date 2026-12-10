import Link from "next/link";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { seminarSummary, tenantDaily } from "@/lib/stats";
import { DailyRegistrations } from "@/components/admin/charts/Charts";
import { formatInZone, nowMs } from "@/lib/time";

const statusLabel: Record<string, string> = { draft: "Taslak", published: "Yayında", archived: "Arşiv" };

export default async function AdminHome() {
  const tenant = await getTenant();
  const db = getDb();
  const [list, daily] = await Promise.all([seminarSummary(db, tenant.id), tenantDaily(db, tenant.id, "Europe/Berlin", 30)]);
  const maxRegs = Math.max(1, ...list.map((s) => s.regs));
  const upcoming = list.filter((s) => s.status === "published" && s.startsAt.getTime() > nowMs()).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const next = upcoming[0];
  const upcomingRegs = upcoming.reduce((a, s) => a + s.regs, 0);
  const totalRegs = list.reduce((a, s) => a + s.regs, 0);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Seminerler</h1>
        <Link href="/admin/seminars/new" className="btn">+ Yeni seminer</Link>
      </div>
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card">
          <div className="text-sm text-ink-soft">Sıradaki seminer</div>
          {next ? (
            <Link href={`/admin/seminars/${next.id}`} className="mt-1 block font-semibold hover:text-terra">
              {next.title}
              <span className="block text-sm font-normal text-ink-soft">{formatInZone(next.startsAt, next.timezone)} · {next.regs} kayıt</span>
            </Link>
          ) : (
            <div className="mt-1 text-ink-soft">Yayında seminer yok</div>
          )}
        </div>
        <div className="card">
          <div className="text-sm text-ink-soft">Yaklaşan seminerlerdeki kayıtlar</div>
          <div className="font-display text-4xl">{upcomingRegs}</div>
        </div>
        <div className="card">
          <div className="text-sm text-ink-soft">Tüm zamanlar kayıt</div>
          <div className="font-display text-4xl">{totalRegs}</div>
        </div>
      </section>
      <DailyRegistrations data={daily} title="Son 30 gün: tüm seminerlerde kayıtlar" />
      {list.length === 0 ? (
        <div className="card text-zinc-600">Henüz seminer yok. Önce danışmanları ekleyin, sonra bir seminer oluşturun.</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-500">
              <tr>
                <th className="p-3">Seminer</th>
                <th className="p-3">Tarih (Almanya)</th>
                <th className="p-3">Durum</th>
                <th className="p-3 text-right">Kayıt</th>
                <th className="p-3 text-right">Havuz</th>
                <th className="p-3 text-right">Link tıklama</th>
                <th className="p-3 text-right">Toplantıya giriş</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} className="border-t border-zinc-100 hover:bg-zinc-50">
                  <td className="p-3 font-medium">
                    <Link href={`/admin/seminars/${s.id}`} className="text-blue-700 hover:underline">{s.title}</Link>
                    <Link
                      href={`/admin/seminars/new?from=${s.id}`}
                      className="ml-2 text-xs font-normal text-zinc-500 hover:text-terra hover:underline"
                      title="Bu seminerin bilgileriyle yeni seminer oluştur"
                    >
                      kopyala
                    </Link>
                  </td>
                  <td className="p-3">{formatInZone(s.startsAt, s.timezone)}</td>
                  <td className="p-3">{statusLabel[s.status] ?? s.status}</td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-2" title={`${s.regs - s.pool} danışman linki · ${s.pool} havuz`}>
                      <div className="flex h-2.5 w-24 justify-start gap-[2px]">
                        <div className="flex h-full gap-[2px]" style={{ width: `${(s.regs / maxRegs) * 100}%` }}>
                          {s.regs - s.pool > 0 && <div className="h-full bg-series-1" style={{ flexGrow: s.regs - s.pool, borderRadius: s.pool ? 0 : "0 3px 3px 0" }} />}
                          {s.pool > 0 && <div className="h-full rounded-r-[3px] bg-series-2" style={{ flexGrow: s.pool }} />}
                        </div>
                      </div>
                      <span className="w-10 text-right font-semibold tabular-nums">{s.regs}</span>
                    </div>
                  </td>
                  <td className="p-3 text-right">{s.pool}</td>
                  <td className="p-3 text-right">{s.clicks}</td>
                  <td className="p-3 text-right">{s.joins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
