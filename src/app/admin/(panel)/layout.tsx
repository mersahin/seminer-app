import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Seminer Admin" };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3 text-sm">
          <Link href="/admin" className="font-bold">Seminer Admin</Link>
          <Link href="/admin" className="hover:underline">Seminerler</Link>
          <Link href="/admin/consultants" className="hover:underline">Danışmanlar</Link>
          <Link href="/admin/settings" className="hover:underline">Ayarlar</Link>
          <span className="ml-auto text-zinc-500">{user.email}</span>
          <form action={logoutAction}>
            <button className="text-zinc-600 hover:underline">Çıkış</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
