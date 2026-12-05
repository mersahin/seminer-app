import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { getDb } from "@/db";
import { consultants } from "@/db/schema";
import { getTenant } from "@/lib/data";

export default async function EditConsultant({ params }: PageProps<"/admin/consultants/[id]">) {
  const { id } = await params;
  const tenant = await getTenant();
  const [c] = await getDb().select().from(consultants).where(and(eq(consultants.id, id), eq(consultants.tenantId, tenant.id))).limit(1);
  if (!c) notFound();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{c.name}</h1>
      <p className="text-sm text-amber-700">Kodu değiştirirsen daha önce paylaşılan linkler çalışmaz.</p>
      <ConsultantForm
        initial={{ id: c.id, name: c.name, code: c.code, email: c.email ?? "", phone: c.phone ?? "", bookingUrl: c.bookingUrl ?? "", weight: c.weight, active: c.active }}
      />
    </div>
  );
}
