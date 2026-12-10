/**
 * Resets the e2e database: drops everything, runs all migrations, seeds the tenant and a superadmin.
 * Refuses to run against anything that does not look like a local/CI test database.
 */
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "../src/db";
import { adminUsers, tenants } from "../src/db/schema";
import { hashPassword } from "../src/lib/auth";
import { E2E } from "./env";

async function main() {
  const url = E2E.databaseUrl;
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "postgres"].includes(host) || !/e2e|test/.test(url))
    throw new Error(`Refusing to reset non-test database ${host}`);
  const db = createDb(url);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: "drizzle" });
  const [tenant] = await db
    .insert(tenants)
    .values({
      slug: "default",
      name: E2E.brand,
      senderName: E2E.brand,
      senderEmail: E2E.senderEmail,
      defaultBookingUrl: E2E.tenantBookingUrl,
      legal: {
        companyName: E2E.legalCompany,
        address: "Musterstraße 1\n10115 Berlin",
        representative: "Max Mustermann",
        email: "info@almanyada-emlak.test",
      },
    })
    .returning();
  await db.insert(adminUsers).values({
    tenantId: tenant.id,
    email: E2E.admin.email,
    passwordHash: await hashPassword(E2E.admin.password),
    role: "superadmin",
  });
  console.log("e2e database ready");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
