import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { databaseUrl, isLocalCatalogDatabase } from "../src/config";
import { createDatabase } from "../src/db/connection";
import { candidates, readPrepared, reviewDir } from "./prepare-places";
import { upsertPlace } from "./publish-places";

async function seed() {
  const url = databaseUrl();
  if (process.env.NODE_ENV === "production" || !isLocalCatalogDatabase(url)) {
    throw new Error("The local seed requires the loopback outscout_places database.");
  }
  const approvals = new Set((await readFile(join(reviewDir, "approvals.txt"), "utf8")).trim().split(/\r?\n/).map((line) => line.trim()));
  const publicBase = new URL(process.env.PLACES_DEV_PHOTO_BASE || `http://127.0.0.1:${process.env.PORT || 4001}`);
  const catalog = createDatabase(url);
  let imported = 0;
  try {
    for (const candidate of await candidates()) {
      const { record } = await readPrepared(candidate);
      if (!record || !approvals.has(`${record.wikidataId} ${record.image.hash}`)) continue;
      await upsertPlace(catalog.db, record, {
        publicUrl: new URL(`/dev-photos/${record.wikidataId}.webp`, publicBase).href,
        storageKey: `local/${record.wikidataId}`,
      });
      imported += 1;
    }
  } finally {
    await catalog.pool.end();
  }
  if (!imported || imported !== approvals.size) throw new Error(`Seeded ${imported} of ${approvals.size} approved places.`);
  console.log(`Seeded ${imported} approved places with local photos.`);
}

void seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Local catalog seed failed.");
  process.exitCode = 1;
});
