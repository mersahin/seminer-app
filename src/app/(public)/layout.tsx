import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getTenant();
  return {
    metadataBase: new URL(getEnv().APP_URL!),
    title: { default: tenant.name, template: `%s | ${tenant.name}` },
    description: "Almanya'da ev sahibi olmak isteyenler için ücretsiz, Türkçe online seminerler.",
    openGraph: { type: "website", siteName: tenant.name, locale: "tr_TR" },
    twitter: { card: "summary_large_image" },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const tenant = await getTenant();
  const isTest = getEnv().TEST_ENV === "1";
  return (
    <div className="grain flex min-h-screen flex-col">
      {isTest && (
        <div className="bg-gold py-1.5 text-center text-xs font-semibold uppercase tracking-widest text-ink">
          Test ortamı · Buradaki veriler örnektir, e-posta gönderilmez
        </div>
      )}
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-cream/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-display text-lg font-semibold">{tenant.name}</span>
          </Link>
          <nav className="ml-auto flex items-center gap-5 text-sm text-ink-soft">
            <Link href="/#seminerler" className="hidden hover:text-ink sm:inline">Seminerler</Link>
            <Link href="/#sss" className="hidden hover:text-ink sm:inline">Sık sorulanlar</Link>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-ink" aria-label="Instagram">
              <InstagramIcon />
              <span className="hidden md:inline">{INSTAGRAM_HANDLE}</span>
            </a>
          </nav>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="mt-16 border-t border-ink/10 bg-ink text-cream/80">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5 text-cream">
              <BrandMark className="h-8 w-8" />
              <span className="font-display text-lg font-semibold">{tenant.name}</span>
            </div>
            <p className="mt-3 text-sm text-cream/60">Almanya&apos;da ev sahibi olmak isteyenler için ücretsiz, Türkçe online seminerler.</p>
          </div>
          <div className="text-sm">
            <p className="mb-2 font-semibold text-cream">Takip edin</p>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-cream">
              <InstagramIcon /> {INSTAGRAM_HANDLE}
            </a>
          </div>
          <div className="text-sm">
            <p className="mb-2 font-semibold text-cream">Yasal</p>
            <Link href="/impressum" className="block hover:text-cream">Impressum</Link>
            <Link href="/erstinformation" className="block hover:text-cream">Erstinformation</Link>
            <Link href="/datenschutz" className="block hover:text-cream">Gizlilik / Datenschutz</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
    </svg>
  );
}
