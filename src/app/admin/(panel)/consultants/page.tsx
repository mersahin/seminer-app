import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { getDb } from "@/db";
import { consultants } from "@/db/schema";
import { getTenant } from "@/lib/data";

export default async function ConsultantsPage() {
  const tenant = await getTenant();
  const list = await getDb().select().from(consultants).where(eq(consultants.tenantId, tenant.id)).orderBy(asc(consultants.name));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Danışmanlar</h1>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Ad</th>
              <th className="p-3">Kod</th>
              <th className="p-3">E-posta</th>
              <th className="p-3">Randevu linki</th>
              <th className="p-3">Ağırlık</th>
              <th className="p-3">Durum</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-t border-zinc-100">
                <td className="p-3 font-medium">
                  <Link className="text-blue-700 hover:underline" href={`/admin/consultants/${c.id}`}>{c.name}</Link>
                </td>
                <td className="p-3 font-mono">{c.code}</td>
                <td className="p-3">{c.email}</td>
                <td className="p-3 max-w-[240px] truncate">{c.bookingUrl ?? <span className="text-zinc-400">varsayılan</span>}</td>
                <td className="p-3">{c.weight}</td>
                <td className="p-3">{c.active ? "Aktif" : "Pasif"}</td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td className="p-3 text-zinc-500" colSpan={6}>Henüz danışman yok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <h2 className="text-lg font-semibold">Yeni danışman</h2>
      <ConsultantForm initial={{ name: "", code: "", email: "", phone: "", bookingUrl: "", weight: 1, active: true }} />
    </div>
  );
}
