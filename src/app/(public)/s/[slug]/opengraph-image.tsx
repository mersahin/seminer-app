import { getPublicSeminar, getTenant } from "@/lib/data";
import { brandOgImage, customImage, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Seminer";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await getTenant();
  const s = await getPublicSeminar(tenant.id, slug);
  const custom = await customImage(s?.ogImageUrl);
  if (custom) return custom;
  return brandOgImage({ brand: tenant.name, title: s?.title ?? tenant.name, date: s?.startsAt, timeZone: s?.timezone });
}
