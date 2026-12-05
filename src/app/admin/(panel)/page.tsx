import Link from "next/link";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { seminarSummary } from "@/lib/stats";
import { formatInZone, nowMs } from "@/lib/time";

const statusLabel: Record<string, string> = { draft: "Taslak", published: "Yayında", archived: "Arşiv" };

export default async function AdminHome() {
  const tenant = await getTenant();
  const list = await seminarSummary(getDb(), tenant.id);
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
                  </td>
                  <td className="p-3">{formatInZone(s.startsAt, s.timezone)}</td>
                  <td className="p-3">{statusLabel[s.status] ?? s.status}</td>
                  <td className="p-3 text-right font-semibold">{s.regs}</td>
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
