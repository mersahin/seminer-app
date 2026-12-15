import { asc, eq } from "drizzle-orm";
import { resetAdminTwoFactorAction, toggleAdminAction } from "@/app/admin/actions";
import { CreateAdminForm, ResetPasswordButton } from "@/components/admin/AdminUserForms";
import { getDb } from "@/db";
import { adminUsers } from "@/db/schema";
import { requireSuperadmin } from "@/lib/auth";
import { formatInZone } from "@/lib/time";

export default async function UsersPage() {
  const me = await requireSuperadmin();
  const users = await getDb().select().from(adminUsers).where(eq(adminUsers.tenantId, me.tenantId)).orderBy(asc(adminUsers.createdAt));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin hesapları</h1>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">E-posta</th>
              <th className="p-3">Ad</th>
              <th className="p-3">Rol</th>
              <th className="p-3">Durum</th>
              <th className="p-3">2FA</th>
              <th className="p-3">Son giriş</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-zinc-100 align-top">
                <td className="p-3 font-medium">{u.email}{u.id === me.id && <span className="ml-2 text-xs text-ink-soft">(sen)</span>}</td>
                <td className="p-3">{u.name}</td>
                <td className="p-3">{u.role === "superadmin" ? "Süper admin" : "Admin"}</td>
                <td className="p-3">{u.active ? "Aktif" : <span className="text-red-600">Pasif</span>}</td>
                <td className="p-3">{u.totpEnabledAt ? <span className="text-green-700">Açık</span> : <span className="text-zinc-500">Kapalı</span>}</td>
                <td className="p-3">{u.lastLoginAt ? formatInZone(u.lastLoginAt, "Europe/Berlin") : "—"}</td>
                <td className="space-y-2 p-3">
                  {u.id !== me.id && (
                    <>
                      <ResetPasswordButton id={u.id} />
                      <form action={toggleAdminAction}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="text-xs text-ink-soft hover:underline">{u.active ? "Pasifleştir" : "Aktifleştir"}</button>
                      </form>
                      {u.totpEnabledAt && (
                        <form action={resetAdminTwoFactorAction}>
                          <input type="hidden" name="id" value={u.id} />
                          <button className="text-xs text-red-700 hover:underline" title="Telefonunu kaybeden ve kurtarma kodu olmayan admin için">2FA&apos;yı sıfırla</button>
                        </form>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CreateAdminForm />
    </div>
  );
}
