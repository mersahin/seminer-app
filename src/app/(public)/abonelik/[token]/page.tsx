import type { Metadata } from "next";
import { PublicShell } from "@/components/PublicShell";
import { PreferencesForm } from "@/components/PreferencesForm";
import { getDb } from "@/db";
import { preferenceTarget } from "@/lib/preferences";
import { EMAIL_CATEGORIES, type EmailCategory } from "@/lib/unsubscribe";

export const metadata: Metadata = { title: "E-posta tercihleri", robots: { index: false, follow: false } };

/** Personal email preferences from the link at the bottom of every email: leave one type or all. */
export default async function PreferencesPage({ params, searchParams }: PageProps<"/abonelik/[token]">) {
  const { token } = await params;
  const q = await searchParams;
  const target = await preferenceTarget(getDb(), token);
  const locale = target?.locale === "de" ? "de" : "tr";
  if (!target) {
    return (
      <PublicShell locale={locale}>
        <div className="card space-y-2">
          <h1 className="text-2xl font-bold">Link geçersiz · Link ungültig</h1>
          <p className="text-sm text-ink-soft">
            Bu link artık geçerli değil (kaydınız silinmiş olabilir). Dieser Link ist nicht mehr gültig.
          </p>
        </div>
      </PublicShell>
    );
  }
  const focus = EMAIL_CATEGORIES.some((c) => c.key === q.c) ? (q.c as EmailCategory) : null;
  return (
    <PublicShell locale={locale}>
      <PreferencesForm token={token} locale={locale} name={target.firstName} unsubscribed={target.unsubscribed} focus={focus} />
    </PublicShell>
  );
}
