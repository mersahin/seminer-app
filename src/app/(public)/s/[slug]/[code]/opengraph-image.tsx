import { getConsultantByCode, getPublicSeminar, getTenant } from "@/lib/data";
import { brandOgImage, customImage, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Seminer";

export default async function Image({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  const tenant = await getTenant();
  const [s, c] = await Promise.all([getPublicSeminar(tenant.id, slug), getConsultantByCode(tenant.id, code)]);
  const custom = await customImage(s?.ogImageUrl);
  if (custom) return custom;
  return brandOgImage({ brand: tenant.name, title: s?.title ?? tenant.name, date: s?.startsAt, timeZone: s?.timezone, inviter: c?.name });
}
