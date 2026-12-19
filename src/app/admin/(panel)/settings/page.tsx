import { PasswordForm } from "@/components/admin/PasswordForm";
import { TwoFactorCard } from "@/components/admin/TwoFactorCard";
import { requireAdmin } from "@/lib/auth";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { senderFor } from "@/lib/email";
import { checkSenderDomain } from "@/lib/maildns";
import { getDb } from "@/db";
import { smtp2goUsage } from "@/lib/smtp2go-quota";
import { Smtp2goLimitsForm } from "@/components/admin/Smtp2goLimitsForm";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ rc?: string }> }) {
  const me = await requireAdmin();
  const { rc } = await searchParams;
  const t = await getTenant();
  const l = t.legal;
  const sender = senderFor(t);
  const appHost = (() => {
    try {
      return new URL(getEnv().APP_URL ?? "").hostname;
    } catch {
      return null;
    }
  })();
  const checks = await checkSenderDomain(sender.email, appHost);
  const allOk = checks.every((c) => c.ok);
  const usage = await smtp2goUsage(getDb()).catch(() => null);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Ayarlar</h1>
      <section className="card space-y-3" id="teslim">
        <h2 className="text-lg font-semibold">E-posta teslim kontrolü {allOk ? "✅" : "⚠️"}</h2>
        <p className="text-sm text-ink-soft">
          Şu an gönderen: <b>{sender.name}</b> &lt;{sender.email ?? "yok"}&gt;. E-postaların spam&apos;e düşmemesi için gönderen alan adı Brevo&apos;da
          doğrulanmış olmalı (Brevo &gt; Settings &gt; Senders, Domains, IPs &gt; Domains).
        </p>
        <ul className="space-y-1 text-sm">
          {checks.map((c) => (
            <li key={c.id + c.label} className="flex gap-2">
              <span>{c.ok ? (c.warn ? "🟡" : "✅") : "❌"}</span>
              <span>
                <b>{c.label}:</b> <span className="[overflow-wrap:anywhere]">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-zinc-500">Kayıtlar her açılışta DNS&apos;ten okunur. Test için E-postalar sayfasındaki &quot;Bana test gönder&quot; butonunu kullanın.</p>
      </section>
      <section className="card space-y-3" id="smtp2go">
        <h2 className="text-lg font-semibold">SMTP2GO paket limitleri</h2>
        <p className="text-sm text-ink-soft">
          SMTP2GO paketinizin limitlerini girin. Kullanım %80&apos;e gelince uyarı verilir, limite 5 e-posta kala gönderim otomatik olarak Brevo&apos;ya geçer.
          Ücretsiz paket: aylık 1.000, günlük 200. Starter: aylık 10.000, günlük limit yok (0).
        </p>
        {usage && (
          <p className="text-sm" data-testid="smtp2go-limits-usage">
            Şu anki kullanım: son 30 gün <b>{usage.month}</b>{usage.monthlyLimit ? ` / ${usage.monthlyLimit}` : ""} · son 24 saat <b>{usage.day}</b>
            {usage.dailyLimit ? ` / ${usage.dailyLimit}` : ""}
          </p>
        )}
        <Smtp2goLimitsForm monthlyLimit={usage?.monthlyLimit ?? 10000} dailyLimit={usage?.dailyLimit ?? 0} />
      </section>
      <PasswordForm />
      <TwoFactorCard
        enabledAt={me.totpEnabledAt ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Berlin", dateStyle: "medium" }).format(me.totpEnabledAt) : null}
        recoveryLeft={me.totpRecoveryHashes?.length ?? 0}
        lowWarning={rc === "low"}
      />
      <SettingsForm
        initial={{
          name: t.name,
          defaultBookingUrl: t.defaultBookingUrl ?? "",
          whatsappChannelUrl: t.whatsappChannelUrl ?? "",
          afterRedirect: t.afterRedirect ?? "",
          contactTeam: l.contactTeam ?? "",
          erstinformation: l.erstinformation ?? "",
          senderName: t.senderName ?? "",
          senderEmail: t.senderEmail ?? "",
          replyToEmail: t.replyToEmail ?? "",
          inboundForwardTo: t.inboundForwardTo ?? "",
          companyName: l.companyName ?? "",
          address: l.address ?? "",
          representative: l.representative ?? "",
          legalEmail: l.email ?? "",
          legalPhone: l.phone ?? "",
          register: l.register ?? "",
          vatId: l.vatId ?? "",
          dpoContact: l.dpoContact ?? "",
          permits: l.permits ?? "",
          disputeResolution: l.disputeResolution ?? "",
          dataAuthority: l.dataAuthority ?? "",
        }}
      />
    </div>
  );
}
