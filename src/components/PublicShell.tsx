import Link from "next/link";
import { t } from "@/lib/i18n";

export function PublicShell({ locale = "tr", children }: { locale?: string; children: React.ReactNode }) {
  const d = t(locale);
  return (
    <div className="flex min-h-screen flex-col" lang={locale}>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:py-12">{children}</main>
      <footer className="py-6 text-center text-xs text-zinc-500">
        <Link href="/impressum" className="hover:underline">{d.imprint}</Link>
        <span className="mx-2">·</span>
        <Link href="/datenschutz" className="hover:underline">{d.privacy}</Link>
      </footer>
    </div>
  );
}
