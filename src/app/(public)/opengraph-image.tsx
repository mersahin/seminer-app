import { getTenant } from "@/lib/data";
import { brandOgImage, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Almanya'da Emlak";

export default async function Image() {
  const tenant = await getTenant();
  return brandOgImage({ brand: tenant.name, title: "Almanya'da ev sahibi olmak düşündüğünüzden yakın.", subtitle: "Türkçe ücretsiz online seminerler" });
}
