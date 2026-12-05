import { and, asc, eq, gt } from "drizzle-orm";
import { redirect } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { hoursAgo } from "@/lib/time";

export default async function Home() {
  const tenant = await getTenant();
  const cutoff = hoursAgo(6);
  const [next] = await getDb()
    .select({ slug: seminars.slug })
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), eq(seminars.status, "published"), gt(seminars.startsAt, cutoff)))
    .orderBy(asc(seminars.startsAt))
    .limit(1);
  if (next) redirect(`/s/${next.slug}`);
  return (
    <PublicShell>
      <div className="card text-center text-zinc-600">Şu anda açık bir seminer yok.</div>
    </PublicShell>
  );
}
