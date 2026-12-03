import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { databaseUrl } from "./config";
import { createDatabase } from "./db/connection";

async function main() {
  const { db, pool } = createDatabase(databaseUrl());
  try {
    await migrate(db, {
      migrationsFolder: resolve(__dirname, "..", "drizzle"),
    });
  } finally {
    await pool.end();
  }
}

void main().catch(() => {
  console.error(
    "Places migrations failed. Verify the database and migration permissions.",
  );
  process.exitCode = 1;
});
