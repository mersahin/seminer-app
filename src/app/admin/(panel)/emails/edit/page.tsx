import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailHtmlEditor } from "@/components/admin/EmailHtmlEditor";
import { getTenant } from "@/lib/data";
import { emailEditorProps } from "@/lib/email-editor";
import { isTemplateKind, kindInfo } from "@/lib/email-templates";
import { effectiveSteps } from "@/lib/reminders";

/** Default template (all seminars) for one email kind and language. */
export default async function EditDefaultEmail({ searchParams }: PageProps<"/admin/emails/edit">) {
  const q = await searchParams;
  const kind = typeof q.kind === "string" ? q.kind : "";
  if (!isTemplateKind(kind)) notFound();
  const lang = q.lang === "de" ? "de" : "tr";
  const tenant = await getTenant();
  const info = kindInfo(kind, effectiveSteps(tenant.reminderSteps));
  const props = await emailEditorProps({ tenant, kind, locale: lang });
  return (
    <div className="space-y-4">
      <Link href="/admin/emails" className="text-sm text-ink-soft hover:underline">← E-posta şablonları</Link>
      <div>
        <h1 className="text-2xl font-bold">
          {info.label} <span className="text-base font-normal text-zinc-500">· varsayılan · {lang === "tr" ? "Türkçe seminerler" : "Almanca seminerler"}</span>
        </h1>
        <p className="text-sm text-ink-soft">{info.when}. Seminere özel şablonu olmayan tüm seminerlerde kullanılır.</p>
      </div>
      <EmailHtmlEditor key={`${kind}:${lang}`} {...props} />
    </div>
  );
}
