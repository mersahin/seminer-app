/** Small consent / source badges shared by the lead list and the lead page. */
import type { ReactNode } from "react";

export function SourceBadge({ source, consultant }: { source: "consultant_link" | "pool" | "admin"; consultant: string | null }) {
  if (source === "consultant_link")
    return (
      <span className="rounded bg-[#c8553d]/15 px-1.5 py-0.5 text-xs font-semibold text-[#8a3324]" title="Danışmanın kendi linkiyle kaydoldu">
        {consultant ?? "Danışman"} linki
      </span>
    );
  return (
    <span
      className="rounded bg-[#2a78b5]/15 px-1.5 py-0.5 text-xs font-semibold text-[#1d5683]"
      title={source === "admin" ? "Admin tarafından eklendi" : "Genel linkten geldi"}
    >
      {source === "admin" ? "Admin ekledi" : "Genel link"}
      {consultant ? ` → ${consultant}` : ""}
    </span>
  );
}

export function ConsentBadges({ contact, email, whatsapp, unsubscribed }: { contact: boolean; email: boolean; whatsapp: boolean; unsubscribed: string[] }) {
  const all = unsubscribed.includes("all");
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid="lead-consent">
      {contact && <B tone="ok" title="Kayıttan sonra e-posta, telefon veya WhatsApp ile iletişime geçilebilir">İletişim izni</B>}
      {email && !contact && <B tone="ok" title="E-posta ile iletişim (danışmanlık teklifi, gelecek seminerler)">E-posta izni</B>}
      {whatsapp && <B tone="ok" title="WhatsApp ile hatırlatma / iletişim izni">WhatsApp</B>}
      {!contact && !email && !whatsapp && <B tone="muted" title="İsteğe bağlı izin yok: sadece kaydolduğu seminerle ilgili e-postalar gönderilebilir">İzin yok</B>}
      {all ? (
        <B tone="bad" title="Tüm e-postalardan çıktı">Abonelikten çıktı</B>
      ) : unsubscribed.length > 0 ? (
        <B tone="warn" title={`Çıktığı e-posta türleri: ${unsubscribed.join(", ")}`}>Kısmi çıkış</B>
      ) : null}
    </span>
  );
}

const TONE = { ok: "bg-green-100 text-green-800", muted: "bg-zinc-100 text-zinc-600", bad: "bg-red-100 text-red-800", warn: "bg-amber-100 text-amber-800" };
function B({ tone, title, children }: { tone: keyof typeof TONE; title: string; children: ReactNode }) {
  return (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${TONE[tone]}`} title={title}>
      {children}
    </span>
  );
}
