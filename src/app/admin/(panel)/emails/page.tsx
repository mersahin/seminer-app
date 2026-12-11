import Link from "next/link";
import { EmailTemplateForm } from "@/components/admin/EmailTemplateForm";
import { getTenant } from "@/lib/data";
import { defaultCopy, TEMPLATE_KINDS, templateKey } from "@/lib/email";
import { t } from "@/lib/i18n";

const WHEN: Record<string, string> = {
  confirmation: "Kayıttan hemen sonra",
  reminder_5d: "Seminerden 5 gün önce",
  reminder_3d: "3 gün önce",
  reminder_24h: "1 gün önce",
  reminder_1h: "1 saat önce",
  starting_now: "Giriş açılınca",
  reminder_waiting: "Başlangıçtan X dk sonra, girmeyenlere",
  reminder_missed: "Seminer bitince, girmeyenlere",
  consultant_notice: "Danışmanın linkiyle kayıt olunca veya havuzdan atanınca (danışmanın e-postasına)",
};

export default async function EmailTemplatesPage({ searchParams }: PageProps<"/admin/emails">) {
  const lang = (await searchParams).lang === "de" ? "de" : "tr";
  const tenant = await getTenant();
  const d = t(lang);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">E-posta metinleri</h1>
          <p className="text-sm text-ink-soft">Katılımcılara ve danışmanlara giden her e-postanın konusunu ve metnini buradan değiştirin. Değişiklik bir sonraki gönderimden itibaren geçerlidir.</p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link href="/admin/emails?lang=tr" className={lang === "tr" ? "btn" : "btn-secondary"}>Türkçe seminerler</Link>
          <Link href="/admin/emails?lang=de" className={lang === "de" ? "btn" : "btn-secondary"}>Almanca seminerler</Link>
        </div>
      </div>
      {TEMPLATE_KINDS.map(({ kind, label }) => {
        const base = defaultCopy(kind, d);
        const own = (tenant.emailTemplates ?? {})[templateKey(lang, kind)] ?? {};
        const ownText = Object.keys(own).filter((k) => k !== "off");
        const defaults = { subject: base.subject, intro: base.intro, extra: base.extra ?? "", button: base.button };
        const current = {
          subject: own.subject ?? defaults.subject,
          intro: own.intro ?? defaults.intro,
          extra: own.extra ?? defaults.extra,
          button: own.button ?? defaults.button,
        };
        return (
          <EmailTemplateForm
            key={`${lang}:${kind}`}
            kind={kind}
            locale={lang}
            label={label}
            when={WHEN[kind] ?? ""}
            current={current}
            defaults={defaults}
            customized={ownText.length > 0}
            hasExtra={!!base.extra}
            toggle={kind === "consultant_notice" ? { enabled: !own.off } : undefined}
            placeholders={kind === "consultant_notice" ? "consultant" : "registrant"}
            previewHref={`/admin/emails/preview?kind=${kind}&lang=${lang}`}
          />
        );
      })}
    </div>
  );
}
