import { PasswordForm } from "@/components/admin/PasswordForm";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { getTenant } from "@/lib/data";

export default async function SettingsPage() {
  const t = await getTenant();
  const l = t.legal;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Ayarlar</h1>
      <PasswordForm />
      <SettingsForm
        initial={{
          name: t.name,
          defaultBookingUrl: t.defaultBookingUrl ?? "",
          senderName: t.senderName ?? "",
          senderEmail: t.senderEmail ?? "",
          replyToEmail: t.replyToEmail ?? "",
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
