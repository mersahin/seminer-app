import type { Metadata } from "next";
import { getTenant } from "@/lib/data";

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getTenant();
  return { title: { default: tenant.name, template: `%s | ${tenant.name}` } };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const tenant = await getTenant();
  return (
    <>
      <div className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-xl px-4 py-3 text-center text-sm font-semibold tracking-wide text-zinc-800">{tenant.name}</div>
      </div>
      {children}
    </>
  );
}
