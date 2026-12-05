import { SeminarEntry } from "@/components/SeminarEntry";

export default async function Page({ params }: PageProps<"/s/[slug]/[code]">) {
  const { slug, code } = await params;
  return <SeminarEntry slug={slug} code={code} />;
}
