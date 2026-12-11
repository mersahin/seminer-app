import { PasswordForm } from "@/components/admin/PasswordForm";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { senderFor } from "@/lib/email";
import { checkSenderDomain } from "@/lib/maildns";

export default async function SettingsPage() {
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
                <b>{c.label}:</b> <span className="break-all">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-zinc-500">Kayıtlar her açılışta DNS&apos;ten okunur. Test için E-postalar sayfasındaki &quot;Bana test gönder&quot; butonunu kullanın.</p>
      </section>
      <PasswordForm />
      <SettingsForm
        initial={{
          name: t.name,
          defaultBookingUrl: t.defaultBookingUrl ?? "",
          whatsappChannelUrl: t.whatsappChannelUrl ?? "",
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
