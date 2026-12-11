import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailHtmlEditor } from "@/components/admin/EmailHtmlEditor";
import { getTenant } from "@/lib/data";
import { emailEditorProps } from "@/lib/email-editor";
import { isTemplateKind, TEMPLATE_KINDS } from "@/lib/email-templates";

/** Default template (all seminars) for one email kind and language. */
export default async function EditDefaultEmail({ searchParams }: PageProps<"/admin/emails/edit">) {
  const q = await searchParams;
  const kind = typeof q.kind === "string" ? q.kind : "";
  if (!isTemplateKind(kind)) notFound();
  const lang = q.lang === "de" ? "de" : "tr";
  const info = TEMPLATE_KINDS.find((k) => k.kind === kind)!;
  const props = await emailEditorProps({ tenant: await getTenant(), kind, locale: lang });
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
