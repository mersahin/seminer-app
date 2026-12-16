import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeminarEntry } from "@/components/SeminarEntry";
import { getTenant } from "@/lib/data";
import { getInviteByCode } from "@/lib/invite";
import { allowRequest } from "@/lib/ratelimit";
import { seminarMetadata } from "@/lib/seo";
import { tagFromSearchParams } from "@/lib/channel";

/**
 * A registrant's invite link /d/{code}: the same page as the inheriting consultant's link (form, quick form,
 * meeting, booking by phase). Registrations through it keep the inviter as "invited by".
 * No personal data of the inviter is shown.
 */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const inv = await getInviteByCode(code);
  if (!inv) return {};
  return { ...seminarMetadata(inv.seminar, { path: `/d/${inv.inviter.inviteCode}`, inviter: inv.consultant?.name }), robots: { index: false, follow: false } };
}

export default async function InvitePage({ params, searchParams }: PageProps<"/d/[code]">) {
  const { code } = await params;
  const sp = await searchParams;
  if (!(await allowRequest("LINK_LIMITER"))) notFound();
  const inv = await getInviteByCode(code);
  if (!inv) notFound();
  const tenant = await getTenant();
  if (inv.seminar.tenantId !== tenant.id) notFound();
  return (
    <SeminarEntry
      slug={inv.seminar.slug}
      code={inv.consultant?.code}
      invite={inv.inviter.inviteCode!}
      auto={sp.auto === "1"}
      tag={tagFromSearchParams(sp)}
      fresh={sp.new === "1"}
    />
  );
}
