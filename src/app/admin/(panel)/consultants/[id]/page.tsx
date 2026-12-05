import { and, eq, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { DeleteConsultantButton } from "@/components/admin/DeleteConsultantButton";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { phaseBoundaries } from "@/lib/phase";

export default async function EditConsultant({ params }: PageProps<"/admin/consultants/[id]">) {
  const { id } = await params;
  const tenant = await getTenant();
  const db = getDb();
  const [c] = await db.select().from(consultants).where(and(eq(consultants.id, id), eq(consultants.tenantId, tenant.id))).limit(1);
  if (!c) notFound();
  if (c.deletedAt) redirect("/admin/consultants");
  const regs = await db
    .select({ seminar: seminars, n: sql<number>`count(*)::int` })
    .from(registrations)
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(eq(registrations.consultantId, c.id))
    .groupBy(seminars.id);
  const now = new Date();
  const total = regs.reduce((a, r) => a + Number(r.n), 0);
  const open = regs.filter((r) => phaseBoundaries(r.seminar).endAt > now).reduce((a, r) => a + Number(r.n), 0);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{c.name}</h1>
      <p className="text-sm text-amber-700">Kodu değiştirirsen daha önce paylaşılan linkler çalışmaz.</p>
      <ConsultantForm
        initial={{ id: c.id, name: c.name, code: c.code, email: c.email ?? "", phone: c.phone ?? "", bookingUrl: c.bookingUrl ?? "", weight: c.weight, active: c.active }}
      />
      <section className="card flex flex-wrap items-center gap-3 border border-red-200">
        <div className="text-sm">
          <div className="font-semibold">Danışmanı sil</div>
          <div className="text-ink-soft">{total} kayıt. Kayıtlar ve istatistikler korunur, linkler genel seminer linki gibi çalışır.</div>
        </div>
        <DeleteConsultantButton
          id={c.id}
          name={c.name}
          registrations={total}
          openRegistrations={open}
          className="ml-auto rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
        />
      </section>
    </div>
  );
}
