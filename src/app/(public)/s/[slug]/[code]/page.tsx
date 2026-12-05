import type { Metadata } from "next";
import { SeminarEntry } from "@/components/SeminarEntry";
import { getPublicSeminar, getTenant } from "@/lib/data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await getPublicSeminar((await getTenant()).id, slug);
  return s ? { title: s.title, description: s.description.slice(0, 160) } : {};
}

export default async function Page({ params }: PageProps<"/s/[slug]/[code]">) {
  const { slug, code } = await params;
  return <SeminarEntry slug={slug} code={code} />;
}
