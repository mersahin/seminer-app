import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { BrandMark } from "@/components/BrandMark";
import { requireAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { activeAlerts } from "@/lib/ops";
import { formatInZone } from "@/lib/time";
import { unreadInboxCount } from "@/lib/inbox";

export const metadata = { title: "Admin" };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  const tenant = await getTenant();
  const isTest = getEnv().TEST_ENV === "1";
  // System problems found by the 15-minute checks: every admin sees them on every page.
  const alerts = await activeAlerts(getDb()).catch(() => []);
  const unread = await unreadInboxCount(tenant.id);
  return (
    <div className="min-h-screen bg-cream">
      <header className="bg-ink text-cream">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 text-sm">
          <Link href="/admin" className="flex items-center gap-2">
            <BrandMark className="h-7 w-7" />
            <span className="font-display text-base font-semibold">{tenant.name}</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-cream/70">Admin</span>
            {isTest && <span className="rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink">Test</span>}
          </Link>
          <Link href="/admin" className="text-cream/80 hover:text-cream">Seminerler</Link>
          <Link href="/admin/consultants" className="text-cream/80 hover:text-cream">Danışmanlar</Link>
          <Link href="/admin/inbox" className="text-cream/80 hover:text-cream">
            Gelen kutusu{unread > 0 && <span className="ml-1 rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-bold text-ink">{unread}</span>}
          </Link>
          <Link href="/admin/emails" className="text-cream/80 hover:text-cream">E-postalar</Link>
          <Link href="/admin/emails/sent" className="text-cream/80 hover:text-cream">Gönderilenler</Link>
          <Link href="/admin/settings" className="text-cream/80 hover:text-cream">Ayarlar</Link>
          {user.role === "superadmin" && <Link href="/admin/users" className="text-cream/80 hover:text-cream">Adminler</Link>}
          {user.role === "superadmin" && <Link href="/admin/logs" className="text-cream/80 hover:text-cream">Kayıtlar</Link>}
          {user.role === "superadmin" && <Link href="/admin/backups" className="text-cream/80 hover:text-cream">Yedekler</Link>}
          <Link href="/admin/changelog" className="text-cream/80 hover:text-cream">Yenilikler</Link>
          <Link href="/" target="_blank" className="text-cream/80 hover:text-cream">Siteyi gör ↗</Link>
          <span className="ml-auto hidden text-cream/50 sm:inline">{user.email}</span>
          <form action={logoutAction}>
            <button className="text-cream/80 hover:text-cream">Çıkış</button>
          </form>
        </nav>
      </header>
      {alerts.length > 0 && (
        <div role="alert" className={alerts.some((a) => a.severity === "critical") ? "bg-red-600 text-white" : "bg-amber-400 text-ink"}>
          <div className="mx-auto max-w-7xl space-y-1 px-5 py-2 text-sm">
            {alerts.map((a) => (
              <div key={a.id}>
                <strong>{a.severity === "critical" ? "Sistem sorunu" : "Uyarı"}:</strong> {a.title}{" "}
                <span className="opacity-80">(başlangıç {formatInZone(a.since, "Europe/Berlin")})</span>
              </div>
            ))}
            {user.role === "superadmin" && (
              <Link href="/admin/logs" className="underline">Ayrıntılar ve sistem durumu →</Link>
            )}
          </div>
        </div>
      )}
      <main className="mx-auto max-w-7xl px-5 py-8">{children}</main>
    </div>
  );
}
