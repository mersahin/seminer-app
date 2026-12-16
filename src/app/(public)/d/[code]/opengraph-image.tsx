import { getTenant } from "@/lib/data";
import { getInviteByCode } from "@/lib/invite";
import { brandOgImage, customImage, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Seminer";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const tenant = await getTenant();
  const inv = await getInviteByCode(code);
  const s = inv?.seminar;
  const custom = await customImage(s?.ogImageUrl);
  if (custom) return custom;
  return brandOgImage({ brand: tenant.name, title: s?.title ?? tenant.name, date: s?.startsAt, timeZone: s?.timezone, inviter: inv?.consultant?.name });
}
