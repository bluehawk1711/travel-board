/**
 * Fills `places.primary_image_url` for rows that have none, using the same
 * license-checked Wikimedia pipeline as the curated import:
 * Wikidata item → eligible Commons file → optimized WebP → R2 →
 * `place_images` credit row → `places.primary_image_url`.
 *
 * Resumable by construction: every run re-queries the rows still missing an
 * image, so an interrupted run simply continues on the next one.
 *
 *   pnpm backfill:images -- --dry-run --limit 10
 *   pnpm backfill:images -- --limit 200 --published-only
 */
import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { and, asc, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { databaseUrl } from "../src/config";
import { createDatabase, type CatalogDatabase } from "../src/db/connection";
import { placeImages, places } from "../src/db/schema";
import { wikimediaUserAgent } from "../src/wikipedia";
import { sha256 } from "./prepare-places";
import { env, httpsUrl } from "./publish-places";
import { Wikimedia } from "./wikimedia";

const DEFAULT_LIMIT = 200;
const MAX_IMAGE_BYTES = 500_000;

interface Args {
  limit: number;
  dryRun: boolean;
  publishedOnly: boolean;
}

type Credit = Omit<
  Awaited<ReturnType<Wikimedia["photo"]>>,
  "buffer"
>;

function parseArgs(argv: string[]): Args {
  const valueOf = (name: string) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const rawLimit = valueOf("--limit");
  const limit = rawLimit === undefined ? DEFAULT_LIMIT : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 5_000) {
    throw new Error("--limit must be an integer between 1 and 5000.");
  }
  return {
    limit,
    dryRun: argv.includes("--dry-run"),
    publishedOnly: argv.includes("--published-only"),
  };
}

function storage() {
  const client = new S3Client({
    endpoint: httpsUrl("R2_ENDPOINT"),
    region: "auto",
    maxAttempts: 3,
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
  });
  return { client, bucket: env("R2_BUCKET"), publicBase: httpsUrl("R2_PUBLIC_BASE_URL") };
}

/** Same optimization budget the curated import uses, so R2 objects stay small. */
async function optimize(buffer: Buffer) {
  const photograph = sharp(buffer, { limitInputPixels: 40_000_000 });
  const metadata = await photograph.metadata();
  if (
    !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
    !metadata.width ||
    metadata.width < 400 ||
    !metadata.height
  ) {
    throw new Error(
      "Commons image needs a supported raster format and adequate resolution",
    );
  }
  const scaled = photograph
    .autoOrient()
    .resize({ width: 1_000, withoutEnlargement: true });
  let output = await scaled
    .clone()
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  if (output.data.length > 200_000) {
    output = await scaled
      .clone()
      .webp({ quality: 70 })
      .toBuffer({ resolveWithObject: true });
  }
  if (output.data.length > MAX_IMAGE_BYTES) {
    throw new Error("Optimized image exceeds 500 KB");
  }
  return output;
}

async function upload(
  target: ReturnType<typeof storage>,
  placeId: string,
  bytes: Buffer,
) {
  const hash = sha256(bytes);
  const storageKey = `places/backfill/${placeId}/${hash}.webp`;
  const object = { Bucket: target.bucket, Key: storageKey };
  await target.client.send(
    new PutObjectCommand({
      ...object,
      Body: bytes,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
      Metadata: { sha256: hash },
    }),
    { abortSignal: AbortSignal.timeout(30_000) },
  );
  const publicUrl = `${target.publicBase}/${storageKey}`;
  const response = await fetch(publicUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (
    !response.ok ||
    response.headers.get("content-type")?.split(";")[0] !== "image/webp" ||
    Number(response.headers.get("content-length")) !== bytes.length
  ) {
    await response.body?.cancel();
    throw new Error(
      "The uploaded WebP is not publicly readable with the expected type and size",
    );
  }
  await response.body?.cancel();
  return { publicUrl, storageKey, hash };
}

async function attach(
  db: CatalogDatabase,
  placeId: string,
  object: { publicUrl: string; storageKey: string },
  credit: Credit,
  image: { width: number; height: number; sizeBytes: number },
) {
  await db.transaction(async (tx) => {
    // Keep exactly one primary row per place before adding the new one.
    await tx
      .update(placeImages)
      .set({ primary: false })
      .where(
        and(eq(placeImages.placeId, placeId), eq(placeImages.primary, true)),
      );
    await tx.insert(placeImages).values({
      placeId,
      storageKey: object.storageKey,
      publicUrl: object.publicUrl,
      sourceUrl: credit.sourceUrl,
      creator: credit.creator,
      licenseId: credit.licenseId,
      licenseUrl: credit.licenseUrl,
      attribution: credit.attribution,
      width: image.width,
      height: image.height,
      sizeBytes: image.sizeBytes,
      primary: true,
    });
    await tx
      .update(places)
      .set({ primaryImageUrl: object.publicUrl, updatedAt: new Date() })
      .where(eq(places.id, placeId));
  });
}

async function backfillOne(
  db: CatalogDatabase,
  wikimedia: Wikimedia,
  target: ReturnType<typeof storage> | undefined,
  row: { id: string; name: string; wikidataId: string | null },
  dryRun: boolean,
): Promise<string> {
  const [existing] = await db
    .select({ publicUrl: placeImages.publicUrl, sizeBytes: placeImages.sizeBytes, width: placeImages.width, height: placeImages.height })
    .from(placeImages)
    .where(
      and(eq(placeImages.placeId, row.id), eq(placeImages.primary, true)),
    )
    .limit(1);
  if (existing) {
    // The photo row exists but the denormalized column was never set.
    await db
      .update(places)
      .set({ primaryImageUrl: existing.publicUrl, updatedAt: new Date() })
      .where(eq(places.id, row.id));
    return `relinked to ${existing.publicUrl}`;
  }

  const [entity] = await wikimedia.entities([row.wikidataId ?? row.name]);
  if (!entity?.labels?.en) throw new Error("no English Wikidata item");
  const { buffer, ...credit } = await wikimedia.photo(entity);
  const output = await optimize(buffer);
  const image = { width: output.info.width, height: output.info.height };

  if (dryRun || !target) {
    return `would store ${credit.filename} (${image.width}×${image.height})`;
  }
  const object = await upload(target, row.id, output.data);
  await attach(db, row.id, object, credit, {
    width: output.info.width,
    height: output.info.height,
    sizeBytes: output.info.size,
  });
  return `stored ${credit.filename} → ${object.publicUrl}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const wikimedia = new Wikimedia(wikimediaUserAgent());
  const target = args.dryRun ? undefined : storage();
  const { db, pool } = createDatabase(databaseUrl());
  try {
    const filter = args.publishedOnly
      ? and(isNull(places.primaryImageUrl), eq(places.published, true))
      : isNull(places.primaryImageUrl);
    const rows = await db
      .select({
        id: places.id,
        name: places.name,
        wikidataId: places.wikidataId,
      })
      .from(places)
      .where(filter)
      .orderBy(asc(places.name))
      .limit(args.limit);
    if (rows.length === 0) {
      console.log(
        "Nothing to backfill: every selected place already has a primary image.",
      );
      return;
    }

    console.log(
      `${args.dryRun ? "Checking" : "Backfilling"} ${rows.length} place(s) missing a primary image…`,
    );
    let done = 0;
    let skipped = 0;
    for (const row of rows) {
      try {
        const outcome = await backfillOne(
          db,
          wikimedia,
          target,
          row,
          args.dryRun,
        );
        done += 1;
        console.log(`[${done}/${rows.length}] ${row.name}: ${outcome}`);
      } catch (error) {
        skipped += 1;
        console.error(
          `[${done + skipped}/${rows.length}] ${row.name}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    console.log(
      `Finished: ${done} processed, ${skipped} skipped. Re-run to continue with any remaining rows.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
