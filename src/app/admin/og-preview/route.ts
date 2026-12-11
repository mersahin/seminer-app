import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";
import { brandOgImage, customImage } from "@/lib/og";
import { isValidTimeZone, zonedLocalToUtc } from "@/lib/time";

/**
 * Live share-image preview for the seminar form (before saving): the same image WhatsApp,
 * Instagram and Facebook will show. ?title=&startsAt=YYYY-MM-DDTHH:mm&tz=&img=<custom url>
 */
export async function GET(req: Request) {
  if (!(await getAdmin())) return new Response("unauthorized", { status: 401 });
  const q = new URL(req.url).searchParams;
  const img = q.get("img");
  if (img && /^https:\/\//.test(img)) {
    const custom = await customImage(img);
    if (custom) return custom;
  }
  const tenant = await getTenant();
  const tz = isValidTimeZone(q.get("tz")) ? q.get("tz")! : "Europe/Berlin";
  const start = q.get("startsAt");
  let date: Date | undefined;
  try {
    date = start && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) ? zonedLocalToUtc(start, tz) : undefined;
  } catch {}
  const res = brandOgImage({ brand: tenant.name, title: (q.get("title") || tenant.name).slice(0, 140), date, timeZone: tz });
  res.headers.set("cache-control", "private, max-age=60");
  return res;
}
