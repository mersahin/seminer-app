import { and, asc, eq, isNull, sql } from "drizzle-orm";
import Link from "next/link";
import { restoreConsultantAction } from "@/app/admin/actions";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { DeleteConsultantButton } from "@/components/admin/DeleteConsultantButton";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { phaseBoundaries } from "@/lib/phase";

export default async function ConsultantsPage() {
  const tenant = await getTenant();
  const db = getDb();
  const [all, regCounts, seminarList] = await Promise.all([
    db.select().from(consultants).where(eq(consultants.tenantId, tenant.id)).orderBy(asc(consultants.name)),
    db
      .select({ consultantId: registrations.consultantId, seminarId: registrations.seminarId, n: sql<number>`count(*)::int` })
      .from(registrations)
      .where(and(eq(registrations.tenantId, tenant.id), isNull(registrations.cancelledAt)))
      .groupBy(registrations.consultantId, registrations.seminarId),
    db.select().from(seminars).where(eq(seminars.tenantId, tenant.id)),
  ]);
  const now = new Date();
  const openSeminars = new Set(seminarList.filter((s) => phaseBoundaries(s).endAt > now).map((s) => s.id));
  const counts = new Map<string, { total: number; open: number }>();
  for (const r of regCounts) {
    if (!r.consultantId) continue;
    const c = counts.get(r.consultantId) ?? { total: 0, open: 0 };
    c.total += Number(r.n);
    if (openSeminars.has(r.seminarId)) c.open += Number(r.n);
    counts.set(r.consultantId, c);
  }
  const list = all.filter((c) => !c.deletedAt);
  const deleted = all.filter((c) => c.deletedAt);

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
              <th className="p-3 text-right">Kayıt</th>
              <th className="p-3">Durum</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-t border-zinc-100">
                <td className="p-3 font-medium">
                  <Link className="text-blue-700 hover:underline" href={`/admin/consultants/${c.id}`}>{c.name}</Link>
                </td>
                <td className="p-3 font-mono">{c.code}</td>
                <td className="p-3">{c.email || <span className="text-amber-700" title="Yeni katılımcı bildirimi gitmez">e-posta yok</span>}</td>
                <td className="p-3 max-w-[240px] truncate">{c.bookingUrl ?? <span className="text-zinc-400">varsayılan</span>}</td>
                <td className="p-3">{c.weight}</td>
                <td className="p-3 text-right">{counts.get(c.id)?.total ?? 0}</td>
                <td className="p-3">{c.active ? "Aktif" : "Pasif"}</td>
                <td className="p-3 text-right">
                  <DeleteConsultantButton
                    id={c.id}
                    name={c.name}
                    registrations={counts.get(c.id)?.total ?? 0}
                    openRegistrations={counts.get(c.id)?.open ?? 0}
                  />
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td className="p-3 text-zinc-500" colSpan={8}>Henüz danışman yok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <h2 className="text-lg font-semibold">Yeni danışman</h2>
      <ConsultantForm initial={{ name: "", code: "", email: "", phone: "", bookingUrl: "", weight: 1, active: true }} />

      {deleted.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Silinen danışmanlar ({deleted.length})</summary>
          <p className="mt-2 text-sm text-ink-soft">
            Kayıtları ve istatistikleri korunur. Link kodları rezerve kalır; geri alınca linkler tekrar bu danışmana çalışır.
          </p>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {deleted.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <Link href={`/admin/consultants/${c.id}`} className="font-medium text-blue-700 hover:underline">{c.name}</Link>
                <span className="font-mono text-zinc-500">{c.code}</span>
                <span className="text-zinc-500">{counts.get(c.id)?.total ?? 0} kayıt</span>
                <form action={restoreConsultantAction} className="ml-auto">
                  <input type="hidden" name="id" value={c.id} />
                  <button className="text-xs text-blue-700 hover:underline">Geri al</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
