import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { cache } from "react";
import * as schema from "./schema";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv } from "@/lib/env";

export type DB = PostgresJsDatabase<typeof schema>;

export function createDb(connectionString: string): DB {
  const client = postgres(connectionString, {
    max: 5,
    // Hyperdrive does its own pooling; prepared statements are fine with it.
    fetch_types: false,
  });
  return drizzle(client, { schema });
}

/**
 * One client per request. On Workers, I/O objects cannot be shared across requests,
 * so we must not keep a module-level client there.
 */
const isWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
const perRequest = new WeakMap<object, DB>();
const g = globalThis as unknown as { __seminerDb?: DB };

export const getDb = cache((): DB => {
  const env = getEnv();
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL / HYPERDRIVE not configured");
  // Workers: sockets cannot be shared across requests -> one client per request.
  if (isWorkers) {
    let key: object | undefined;
    try {
      key = getCloudflareContext().ctx as unknown as object;
    } catch {}
    if (!key) return createDb(url);
    let db = perRequest.get(key);
    if (!db) perRequest.set(key, (db = createDb(url)));
    return db;
  }
  // Node (dev, tests, scripts): one shared pool for the process.
  return (g.__seminerDb ??= createDb(url));
});

export { schema };
