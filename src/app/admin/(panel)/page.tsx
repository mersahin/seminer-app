import Link from "next/link";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { seminarSummary } from "@/lib/stats";
import { formatInZone } from "@/lib/time";

const statusLabel: Record<string, string> = { draft: "Taslak", published: "Yayında", archived: "Arşiv" };

export default async function AdminHome() {
  const tenant = await getTenant();
  const list = await seminarSummary(getDb(), tenant.id);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Seminerler</h1>
        <Link href="/admin/seminars/new" className="btn">+ Yeni seminer</Link>
      </div>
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
