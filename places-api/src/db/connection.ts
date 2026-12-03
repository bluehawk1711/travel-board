import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: 2_000,
    statement_timeout: 3_000,
    idleTimeoutMillis: 30_000,
  });
  return { pool, db: drizzle(pool) };
}

export type CatalogDatabase = ReturnType<typeof createDatabase>["db"];
