import { SeminarEntry } from "@/components/SeminarEntry";

export default async function Page({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  return <SeminarEntry slug={slug} />;
}
