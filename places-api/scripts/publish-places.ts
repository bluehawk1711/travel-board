import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { and, eq } from "drizzle-orm";
import { databaseUrl } from "../src/config";
import { createDatabase, type CatalogDatabase } from "../src/db/connection";
import {
  categories,
  cities,
  countries,
  placeImages,
  places,
  regions,
} from "../src/db/schema";
import {
  candidates,
  type PreparedPlace,
  readPrepared,
  reviewDir,
  sha256,
} from "./prepare-places";

const FEATURED_PLACES = new Set([
  "Q836531",
  "Q456817",
  "Q1483099",
  "Q9141",
  "Q864862",
  "Q192764",
  "Q243",
]);
const FEATURED_CITIES = new Set([
  "jaipur-in",
  "jodhpur-in",
  "agra-in",
  "mumbai-in",
  "paris-fr",
]);

export function env(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`${name} is required for publishing`);
  return value;
}

export function httpsUrl(name: string) {
  const url = new URL(env(name));
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      `${name} must be an HTTPS URL without credentials or query parameters`,
    );
  }
  return url.href.replace(/\/$/, "");
}

function slug(name: string) {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function verifiedUpload(
  storage: S3Client,
  bucket: string,
  publicBase: string,
  place: PreparedPlace,
) {
  const bytes = await readFile(join(reviewDir, `${place.wikidataId}.webp`));
  if (
    sha256(bytes) !== place.image.hash ||
    bytes.length !== place.image.sizeBytes
  ) {
    throw new Error("Image bytes do not match the reviewed photo");
  }
  const storageKey = `places/${place.wikidataId}/${place.image.hash}.webp`;
  const object = { Bucket: bucket, Key: storageKey };
  let exists = false;
  try {
    const current = await storage.send(new HeadObjectCommand(object), {
      abortSignal: AbortSignal.timeout(15_000),
    });
    exists =
      current.ContentLength === bytes.length &&
      current.Metadata?.sha256 === place.image.hash;
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !["NotFound", "NoSuchKey"].includes(error.name)
    )
      throw error;
  }
  if (!exists) {
    await storage.send(
      new PutObjectCommand({
        ...object,
        Body: bytes,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
        Metadata: { sha256: place.image.hash },
      }),
      { abortSignal: AbortSignal.timeout(30_000) },
    );
  }
  const publicUrl = `${publicBase}/${storageKey}`;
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
  if (sha256(Buffer.from(await response.arrayBuffer())) !== place.image.hash) {
    throw new Error("Public image bytes differ from the approved WebP");
  }
  return { publicUrl, storageKey };
}

export async function upsertPlace(
  db: CatalogDatabase,
  place: PreparedPlace,
  object: { publicUrl: string; storageKey: string },
) {
  await db.transaction(async (tx) => {
    const countryName =
      new Intl.DisplayNames(["en"], { type: "region" }).of(place.country) ??
      place.country;
    await tx
      .insert(countries)
      .values({
        name: countryName,
        isoCode: place.country,
        slug: slug(countryName),
      })
      .onConflictDoNothing();
    const [country] = await tx
      .select()
      .from(countries)
      .where(eq(countries.isoCode, place.country))
      .limit(1);
    const regionSlug = slug(place.region);
    await tx
      .insert(regions)
      .values({ name: place.region, countryId: country.id, slug: regionSlug })
      .onConflictDoNothing();
    const [region] = await tx
      .select()
      .from(regions)
      .where(
        and(eq(regions.countryId, country.id), eq(regions.slug, regionSlug)),
      )
      .limit(1);
    const citySlug = slug(`${place.city}-${place.country}`);
    await tx
      .insert(cities)
      .values({
        name: place.city,
        slug: citySlug,
        featured: FEATURED_CITIES.has(citySlug),
        countryId: country.id,
        regionId: region.id,
        ...place.cityCoordinates,
      })
      .onConflictDoNothing();
    const [city] = await tx
      .select()
      .from(cities)
      .where(eq(cities.slug, citySlug))
      .limit(1);
    const categorySlug = slug(place.category);
    await tx
      .insert(categories)
      .values({ name: place.category, slug: categorySlug })
      .onConflictDoNothing();
    const [category] = await tx
      .select()
      .from(categories)
      .where(eq(categories.slug, categorySlug))
      .limit(1);
    const importFields = {
      name: place.name,
      categoryId: category.id,
      cityId: city.id,
      regionId: region.id,
      countryId: country.id,
      latitude: place.latitude,
      longitude: place.longitude,
      shortDescription: place.shortDescription,
      sourceUrl: `https://www.wikidata.org/wiki/${place.wikidataId}`,
      searchAliases: place.aliases.join("\n"),
      importMetadata: {
        source: "wikidata",
        imageHash: place.image.hash,
        wikimediaOriginal: place.image.originalUrl,
      },
    };
    const [row] = await tx
      .insert(places)
      .values({
        ...importFields,
        wikidataId: place.wikidataId,
        slug: slug(`${place.name}-${place.wikidataId}`),
        published: true,
        featured: FEATURED_PLACES.has(place.wikidataId),
      })
      .onConflictDoUpdate({
        target: places.wikidataId,
        set: { ...importFields, updatedAt: new Date() },
      })
      .returning({ id: places.id });
    const [current] = await tx
      .select({ storageKey: placeImages.storageKey })
      .from(placeImages)
      .where(
        and(eq(placeImages.placeId, row.id), eq(placeImages.primary, true)),
      )
      .limit(1);
    const primary = !current || current.storageKey === object.storageKey;
    const {
      creator,
      licenseId,
      licenseUrl,
      sourceUrl,
      attribution,
      width,
      height,
      sizeBytes,
    } = place.image;
    const photo = {
      ...object,
      creator,
      licenseId,
      licenseUrl,
      sourceUrl,
      attribution,
      width,
      height,
      sizeBytes,
      primary,
    };
    await tx
      .insert(placeImages)
      .values({ ...photo, placeId: row.id })
      .onConflictDoUpdate({
        target: [placeImages.placeId, placeImages.storageKey],
        set: { publicUrl: object.publicUrl, width, height, sizeBytes, primary },
      });
    if (primary) {
      await tx
        .update(places)
        .set({ primaryImageUrl: object.publicUrl })
        .where(eq(places.id, row.id));
    }
  });
}

export async function publishPlaces() {
  const connectionString = databaseUrl();
  const endpoint = httpsUrl("R2_ENDPOINT");
  const publicBase = httpsUrl("R2_PUBLIC_BASE_URL");
  const bucket = env("R2_BUCKET");
  const storage = new S3Client({
    endpoint,
    region: "auto",
    maxAttempts: 3,
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
  });
  const lines = (await readFile(join(reviewDir, "approvals.txt"), "utf8"))
    .trim()
    .split(/\r?\n/);
  const approvals = new Map<string, string>();
  for (const line of lines) {
    const match = /^(Q\d+)\s+([a-f0-9]{64})$/.exec(line.trim());
    if (!match || approvals.has(match[1]))
      throw new Error(
        "Each approval must contain a unique QID and its approved SHA-256.",
      );
    approvals.set(match[1], match[2]);
  }
  const { db, pool } = createDatabase(connectionString);
  const results: {
    wikidataId: string;
    status: "published" | "failed";
    reason?: string;
  }[] = [];
  try {
    for (const candidate of await candidates()) {
      const { record } = await readPrepared(candidate);
      if (!record || !approvals.has(record.wikidataId)) continue;
      const wikidataId = record.wikidataId;
      if (approvals.get(wikidataId) !== record.image.hash) continue;
      let stage = "upload or verify public image";
      try {
        const object = await verifiedUpload(
          storage,
          bucket,
          publicBase,
          record,
        );
        stage = "commit catalog records";
        await upsertPlace(db, record, object);
        results.push({ wikidataId, status: "published" });
        console.log(`Published ${wikidataId} ${record.name}`);
      } catch (error) {
        const reason = `${stage}: ${error instanceof Error ? error.name : "UnknownError"}`;
        console.error(`Failed ${wikidataId}: ${reason}`);
        results.push({ wikidataId, status: "failed", reason });
      }
      approvals.delete(wikidataId);
    }
  } finally {
    await pool.end();
    storage.destroy();
  }
  for (const wikidataId of approvals.keys()) {
    results.push({
      wikidataId,
      status: "failed",
      reason: "Approved photo is missing or has changed",
    });
  }
  await writeFile(
    join(reviewDir, "publish-report.json"),
    JSON.stringify(
      {
        completedAt: new Date().toISOString(),
        results,
      },
      null,
      2,
    ) + "\n",
  );
  const published = results.filter(
    (result) => result.status === "published",
  ).length;
  console.log(
    `Published ${published} verified photos and places. ${results.length - published} approvals failed.`,
  );
  if (published !== results.length) process.exitCode = 1;
}
