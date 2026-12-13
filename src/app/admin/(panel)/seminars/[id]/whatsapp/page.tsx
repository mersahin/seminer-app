import { and, asc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { personalLink } from "@/lib/email";
import { formatInZone } from "@/lib/time";
import { RegistrantPhoneEdit } from "@/components/admin/RegistrantEdit";
import { WA_STAGES, isWaStage, waLink, waMessage, waNumber } from "@/lib/whatsapp";

export const metadata = { title: "WhatsApp listesi" };

export default async function WhatsappList({ params, searchParams }: PageProps<"/admin/seminars/[id]/whatsapp">) {
  const { id } = await params;
  const sp = await searchParams;
  const stage = isWaStage(sp.stage) ? sp.stage : "1d";
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();
  const rows = await db
    .select({ r: registrations, consultant: consultants.name })
    .from(registrations)
    .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
    .where(and(eq(registrations.seminarId, s.id), eq(registrations.whatsappConsent, true), isNull(registrations.cancelledAt)))
    .orderBy(asc(registrations.createdAt));
  const brand = tenant.senderName || tenant.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href={`/admin/seminars/${s.id}`} className="text-sm text-blue-700 hover:underline">← {s.title}</Link>
          <h1 className="mt-1 text-2xl font-bold">WhatsApp hatırlatma listesi</h1>
          <p className="text-sm text-ink-soft">
            Yalnızca kayıtta &quot;WhatsApp ile hatırlatma&quot; onayı verenler ({rows.length} kişi). Butona basınca WhatsApp hazır mesajla açılır, sen gönderirsin.
            Otomatik gönderim (WhatsApp Business API) sonraki adım.
          </p>
        </div>
        <a href={`/admin/seminars/${s.id}/whatsapp/export?stage=${stage}`} className="btn-secondary">CSV indir</a>
      </div>

      <div className="flex flex-wrap gap-1 text-sm">
        {WA_STAGES.map((st) => (
          <Link key={st.id} href={`?stage=${st.id}`} className={`rounded px-3 py-1.5 ${st.id === stage ? "bg-ink text-cream" : "bg-white ring-1 ring-ink/10 hover:bg-zinc-50"}`}>
            {st.label}
          </Link>
        ))}
      </div>

      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Ad Soyad</th>
              <th className="p-3">Telefon</th>
              <th className="p-3">Danışman</th>
              <th className="p-3">Kayıt</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="p-6 text-center text-ink-soft">Henüz WhatsApp onayı veren kayıt yok.</td></tr>
            )}
            {rows.map(({ r, consultant }) => {
              const num = waNumber(r.phone);
              const text = waMessage({ stage, locale: s.locale, firstName: r.firstName, title: s.title, startsAt: s.startsAt, timezone: s.timezone, link: personalLink(r.token), brand });
              return (
                <tr key={r.id} className="border-t border-zinc-100">
                  <td className="p-3 font-medium">{r.firstName} {r.lastName}</td>
                  <td className="p-3 whitespace-nowrap"><RegistrantPhoneEdit r={r} warn={!num && <span className="ml-1 text-xs text-amber-700">(numara anlaşılamadı)</span>} /></td>
                  <td className="p-3">{consultant ?? <span className="text-zinc-400">Atanmamış</span>}</td>
                  <td className="p-3 whitespace-nowrap">{formatInZone(r.createdAt, s.timezone)}</td>
                  <td className="p-3 text-right">
                    {num && (
                      <a href={waLink(num, text)} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg bg-[#25d366] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                        WhatsApp&apos;ta aç
                      </a>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
