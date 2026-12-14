import type { Metadata } from "next";
import { SeminarEntry } from "@/components/SeminarEntry";
import { getConsultantByCode, getPublicSeminar, getTenant } from "@/lib/data";
import { seminarMetadata } from "@/lib/seo";
import { tagFromSearchParams } from "@/lib/channel";

export async function generateMetadata({ params }: { params: Promise<{ slug: string; code: string }> }): Promise<Metadata> {
  const { slug, code } = await params;
  const tenant = await getTenant();
  const [s, c] = await Promise.all([getPublicSeminar(tenant.id, slug), getConsultantByCode(tenant.id, code)]);
  if (!s) return {};
  return seminarMetadata(s, { path: c ? `/s/${s.slug}/${c.code}` : `/s/${s.slug}`, inviter: c?.name });
}

export default async function Page({ params, searchParams }: PageProps<"/s/[slug]/[code]">) {
  const { slug, code } = await params;
  const sp = await searchParams;
  return <SeminarEntry slug={slug} code={code} auto={sp.auto === "1"} tag={tagFromSearchParams(sp)} fresh={sp.new === "1"} />;
}
