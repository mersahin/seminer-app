/**
 * Creates the default tenant and an admin user.
 *   DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/seed.ts
 */
import { eq } from "drizzle-orm";
import { createDb } from "../src/db";
import { adminUsers, tenants } from "../src/db/schema";
import { hashPassword } from "../src/lib/auth";

async function main() {
  const url = process.env.DATABASE_URL;
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const slug = process.env.DEFAULT_TENANT_SLUG ?? "default";
  if (!url || !email || !password) throw new Error("DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD required");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  const db = createDb(url);
  let [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) {
    [tenant] = await db.insert(tenants).values({ slug, name: process.env.TENANT_NAME ?? "Seminer" }).returning();
    console.log("tenant created", tenant.slug);
  }
  const hash = await hashPassword(password);
  await db
    .insert(adminUsers)
    .values({ tenantId: tenant.id, email, passwordHash: hash, role: "superadmin" })
    .onConflictDoNothing(); // never overwrite an existing admin password (use RESET_ADMIN_PASSWORD=1 to force)
  if (process.env.RESET_ADMIN_PASSWORD === "1") await db.update(adminUsers).set({ passwordHash: hash }).where(eq(adminUsers.email, email));
  console.log("admin ready", email);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
