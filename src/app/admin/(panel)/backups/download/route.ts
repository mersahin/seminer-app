import { adminActor, audit } from "@/lib/audit";
import { getAdmin } from "@/lib/auth";
import { backupBucket } from "@/lib/backup-store";

/** Superadmin download of one backup file (gzip JSON). Contains personal data: always audited. */
export async function GET(req: Request) {
  const me = await getAdmin();
  if (!me || me.role !== "superadmin") return new Response("Forbidden", { status: 403 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!/^db\/\d{4}-\d{2}-\d{2}\/\d{6}Z\.json\.gz$/.test(key)) return new Response("Bad key", { status: 400 });
  const bucket = backupBucket();
  const obj = bucket ? await bucket.get(key) : null;
  if (!obj) return new Response("Not found", { status: 404 });
  await audit({ actor: adminActor(me), action: "export.backup", level: "warn", entityType: "backup", entityId: key, details: { bytes: obj.size } });
  return new Response(await obj.arrayBuffer(), {
    headers: {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="seminer-${key.slice(3).replace(/\//g, "-")}"`,
      "cache-control": "no-store",
    },
  });
}
