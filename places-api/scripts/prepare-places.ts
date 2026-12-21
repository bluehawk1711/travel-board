import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { wikimediaUserAgent } from "../src/wikipedia";
import { coordinates, type Coordinates, Wikimedia } from "./wikimedia";

export const reviewDir = resolve(__dirname, "..", "..", "tmp", "places-import");

export type Candidate = {
  country: string;
  region: string;
  city: string;
  cityArticle: string;
  placeArticle: string;
  category: string;
  commonsFile?: string;
};

export type PreparedPlace = Candidate &
  Coordinates & {
    wikidataId: string;
    cityCoordinates: Coordinates;
    name: string;
    shortDescription: string | null;
    aliases: string[];
    image: {
      hash: string;
      width: number;
      height: number;
      sizeBytes: number;
      filename: string;
      sourceUrl: string;
      originalUrl: string;
      creator: string;
      licenseId: string;
      licenseUrl: string;
      attribution: string;
    };
  };

export async function candidates() {
  const source = await readFile(
    resolve(__dirname, "..", "data", "seed-places.tsv"),
    "utf8",
  );
  return source
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const [
        country,
        region,
        city,
        cityArticle,
        placeArticle,
        category,
        commonsFile,
      ] = line.split("\t");
      if (
        !/^[A-Z]{2}$/.test(country) ||
        !region ||
        !city ||
        !cityArticle ||
        !placeArticle ||
        !category
      ) {
        throw new Error("Invalid seed manifest row");
      }
      return {
        country,
        region,
        city,
        cityArticle,
        placeArticle,
        category,
        ...(commonsFile ? { commonsFile } : {}),
      };
    });
}

export function sha256(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function readPrepared(candidate: Candidate) {
  const receipt = join(
    reviewDir,
    `${sha256(Buffer.from(candidate.placeArticle)).slice(0, 20)}.json`,
  );
  try {
    const record = JSON.parse(await readFile(receipt, "utf8")) as PreparedPlace;
    if (
      /^Q\d+$/.test(record.wikidataId) &&
      Object.entries(candidate).every(
        ([key, value]) => record[key as keyof Candidate] === value,
      )
    ) {
      const bytes = await readFile(
        join(reviewDir, `${record.wikidataId}.webp`),
      );
      if (sha256(bytes) === record.image.hash) return { receipt, record };
    }
  } catch {
    // Missing or changed artifacts can be regenerated on a subsequent run.
  }
  return { receipt, record: null };
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );
}

async function writeReview(places: PreparedPlace[]) {
  const cards = places
    .map((place) => {
      const { wikidataId, name, placeArticle, city, image } = place;
      return (
        `<article><img src="${wikidataId}.webp" width="250" alt="${escapeHtml(name)}">\n` +
        `<h2>${escapeHtml(name)}</h2><p>${escapeHtml(city)} · ${escapeHtml(placeArticle)}</p>\n` +
        `<a href="https://www.wikidata.org/wiki/${wikidataId}">Wikidata</a> · ` +
        `<a href="${escapeHtml(image.sourceUrl)}">Commons source</a> · ${escapeHtml(image.licenseId)}\n` +
        `<p>${escapeHtml(image.creator)}</p><code>${wikidataId} ${image.hash}</code></article>`
      );
    })
    .join("\n");
  await writeFile(
    join(reviewDir, "index.html"),
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<title>Outcasts place image review</title>
<style>body{font:16px system-ui;margin:2rem}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:1.5rem}img{aspect-ratio:4/3;object-fit:contain;width:100%;background:#eee}code{overflow-wrap:anywhere}</style>
<h1>Place image review</h1>
<p>Confirm identity, geographic grouping and image reuse rights. Copy approved IDs and hashes to approvals.txt.</p>
<main>${cards}</main></html>\n`,
  );
}

export async function preparePlaces() {
  const wikimedia = new Wikimedia(wikimediaUserAgent());
  await mkdir(reviewDir, { recursive: true });
  const results: PreparedPlace[] = [];
  const failures: { article: string; error: string }[] = [];
  const cityPoints = new Map<string, Coordinates>();
  const seen = new Set<string>();
  for (const candidate of await candidates()) {
    try {
      const { receipt, record } = await readPrepared(candidate);
      let place = record;
      if (!place) {
        const [entity] = await wikimedia.entities([candidate.placeArticle]);
        if (!entity?.labels?.en)
          throw new Error("No English Wikidata item found");
        if (seen.has(entity.id))
          throw new Error(`Duplicate Wikidata item ${entity.id}`);
        const point = coordinates(entity);
        let cityCoordinates = cityPoints.get(candidate.cityArticle);
        if (!cityCoordinates) {
          const [city] = await wikimedia.entities([candidate.cityArticle]);
          if (!city) throw new Error("No city Wikidata item found");
          cityCoordinates = coordinates(city);
          cityPoints.set(candidate.cityArticle, cityCoordinates);
        }
        const { buffer, ...attribution } = await wikimedia.photo(
          entity,
          candidate.commonsFile,
        );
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
            .webp({ quality: 70 })
            .toBuffer({ resolveWithObject: true });
        }
        if (output.data.length > 500_000)
          throw new Error("Optimized image exceeds 500 KB");
        place = {
          ...candidate,
          ...point,
          wikidataId: entity.id,
          cityCoordinates,
          name: entity.labels.en.value,
          shortDescription: entity.descriptions?.en?.value ?? null,
          aliases: (entity.aliases?.en ?? []).map((alias) => alias.value),
          image: {
            ...attribution,
            hash: sha256(output.data),
            sizeBytes: output.info.size,
            width: output.info.width,
            height: output.info.height,
          },
        };
        await writeFile(
          join(reviewDir, `${place.wikidataId}.webp`),
          output.data,
        );
        await writeFile(receipt, JSON.stringify(place, null, 2) + "\n");
      }
      if (seen.has(place.wikidataId))
        throw new Error(`Duplicate Wikidata item ${place.wikidataId}`);
      seen.add(place.wikidataId);
      results.push(place);
      console.log(`Prepared ${place.wikidataId} ${place.name}`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "unknown failure";
      failures.push({ article: candidate.placeArticle, error: message });
      console.error(`Failed ${candidate.placeArticle}: ${message}`);
    }
  }
  await writeReview(results);
  await writeFile(
    join(reviewDir, "prepare-report.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        prepared: results.length,
        failed: failures,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Prepared ${results.length} photos for review and recorded ${failures.length} failures.`,
  );
  if (failures.length) process.exitCode = 1;
}
