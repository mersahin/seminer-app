import type { Metadata } from "next";
import { SeminarEntry } from "@/components/SeminarEntry";
import { getPublicSeminar, getTenant } from "@/lib/data";
import { seminarMetadata } from "@/lib/seo";
import { tagFromSearchParams } from "@/lib/channel";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await getPublicSeminar((await getTenant()).id, slug);
  return s ? seminarMetadata(s, { path: `/s/${s.slug}` }) : {};
}

export default async function Page({ params, searchParams }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  return <SeminarEntry slug={slug} auto={sp.auto === "1"} tag={tagFromSearchParams(sp)} fresh={sp.new === "1"} />;
}
