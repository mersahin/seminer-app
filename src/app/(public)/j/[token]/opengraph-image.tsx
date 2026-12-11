import { getTenant } from "@/lib/data";
import { brandOgImage, customImage, OG_SIZE } from "@/lib/og";
import { getRegistrationByToken } from "@/lib/personal";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Seminer";

/** Personal links get the seminar's share image too (people forward them in WhatsApp). No personal data in it. */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tenant = await getTenant();
  const s = (await getRegistrationByToken(token))?.seminar;
  const custom = await customImage(s?.ogImageUrl);
  if (custom) return custom;
  return brandOgImage({ brand: tenant.name, title: s?.title ?? tenant.name, date: s?.startsAt, timeZone: s?.timezone });
}
