import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailHtmlEditor } from "@/components/admin/EmailHtmlEditor";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { emailEditorProps } from "@/lib/email-editor";
import { isTemplateKind, kindInfo } from "@/lib/email-templates";
import { effectiveSteps } from "@/lib/reminders";

/** One email kind, just for this seminar (overrides the default template). */
export default async function EditSeminarEmail({ params, searchParams }: PageProps<"/admin/seminars/[id]/emails/edit">) {
  const { id } = await params;
  const q = await searchParams;
  const kind = typeof q.kind === "string" ? q.kind : "";
  if (!isTemplateKind(kind)) notFound();
  const tenant = await getTenant();
  const [s] = await getDb().select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();
  const info = kindInfo(kind, effectiveSteps(tenant.reminderSteps, s.reminderSteps));
  const props = await emailEditorProps({ tenant, kind, locale: s.locale, seminar: s });
  return (
    <div className="space-y-4">
      <Link href={`/admin/seminars/${s.id}/emails`} className="text-sm text-ink-soft hover:underline">← {s.title} · E-postalar</Link>
      <div>
        <h1 className="text-2xl font-bold">
          {info.label} <span className="text-base font-normal text-zinc-500">· yalnızca bu seminer</span>
        </h1>
        <p className="text-sm text-ink-soft">
          {info.when}. {props.customized ? "Bu seminerin kendi şablonu var." : "Şu an varsayılan şablon gösteriliyor; kaydederseniz bu seminere özel olur."}
        </p>
      </div>
      <EmailHtmlEditor key={`${s.id}:${kind}`} {...props} />
    </div>
  );
}
