import Link from "next/link";
import { AdminNav } from "@/components/admin/AdminNav";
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
      <AdminNav
        tenantName={tenant.name}
        email={user.email}
        isTest={isTest}
        isSuperadmin={user.role === "superadmin"}
        unread={unread}
      />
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
      <main className="admin-ui mx-auto max-w-7xl px-4 py-6 sm:px-5 sm:py-8">{children}</main>
    </div>
  );
}
