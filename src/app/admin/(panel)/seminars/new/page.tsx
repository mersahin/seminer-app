import { SeminarForm } from "@/components/admin/SeminarForm";

export default function NewSeminar() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Yeni seminer</h1>
      <SeminarForm
        initial={{
          title: "",
          slug: "",
          description: "",
          locale: "tr",
          timezone: "Europe/Berlin",
          startsAtLocal: "",
          durationMinutes: 90,
          meetingUrl: "",
          meetingOpensBeforeMin: 15,
          bookingSwitchAfterMin: 45,
          defaultBookingUrl: "",
          distributionMode: "auto",
          poolFallbackUrl: "",
          whatsappChannelUrl: "",
          waitingEmailAfterMin: 10,
          missedEmailEnabled: true,
          ogImageUrl: "",
          listed: false,
          askPhone: true,
          phoneRequired: false,
          formFields: [],
          status: "draft",
        }}
      />
    </div>
  );
}
