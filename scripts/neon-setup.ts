/**
 * Migrate + seed over Neon's HTTPS endpoint (for networks where port 5432 is blocked).
 *   NODE_USE_ENV_PROXY=1 DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/neon-setup.ts
 */
import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import * as schema from "../src/db/schema";
import { hashPassword } from "../src/lib/auth";

async function main() {
  const db = drizzle(neon(process.env.DATABASE_URL!), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  console.log("migrations applied");
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  const slug = process.env.DEFAULT_TENANT_SLUG ?? "default";
  let [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.slug, slug));
  if (!tenant) [tenant] = await db.insert(schema.tenants).values({ slug, name: process.env.TENANT_NAME ?? "Seminer" }).returning();
  const hash = await hashPassword(password);
  await db
    .insert(schema.adminUsers)
    .values({ tenantId: tenant.id, email, passwordHash: hash, role: "superadmin" })
    .onConflictDoNothing(); // never overwrite an existing admin password (use RESET_ADMIN_PASSWORD=1 to force)
  if (process.env.RESET_ADMIN_PASSWORD === "1") await db.update(schema.adminUsers).set({ passwordHash: hash }).where(eq(schema.adminUsers.email, email));
  console.log("admin ready", email);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
