import { setTimeout as delay } from "node:timers/promises";
import { decodeHTML } from "entities";

const WIKIDATA = "https://www.wikidata.org/w/api.php";
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const ALLOWED_HOSTS = new Set([
  "www.wikidata.org",
  "commons.wikimedia.org",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
]);
const LICENSES = new Set([
  "CC BY 2.0",
  "CC BY 2.5",
  "CC BY 3.0",
  "CC BY 4.0",
  "CC BY-SA 2.0",
  "CC BY-SA 2.5",
  "CC BY-SA 3.0",
  "CC BY-SA 4.0",
  "CC0",
  "CC0 1.0",
  "PUBLIC DOMAIN",
]);

export type Coordinates = { latitude: number; longitude: number };
type Claim = { rank: string; mainsnak: { datavalue?: { value: unknown } } };
type Entity = {
  id: string;
  labels?: { en?: { value: string } };
  descriptions?: { en?: { value: string } };
  aliases?: { en?: { value: string }[] };
  claims?: Record<string, Claim[]>;
  sitelinks?: { enwiki?: { title: string } };
};
type CommonsImage = {
  url: string;
  thumburl?: string;
  descriptionurl: string;
  extmetadata: Record<string, { value: string }>;
};

class RetryableRequest extends Error {
  constructor(
    message: string,
    readonly delayMs: number,
  ) {
    super(message);
  }
}

function apiUrl(base: string, params: Record<string, string>) {
  return `${base}?${new URLSearchParams({ ...params, format: "json", maxlag: "5" })}`;
}

function text(value: string | undefined) {
  return decodeHTML(
    (value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " "),
  ).trim();
}

function claim(entity: Entity, property: string): unknown {
  const values =
    entity.claims?.[property]?.filter((item) => item.rank !== "deprecated") ??
    [];
  return (values.find((item) => item.rank === "preferred") ?? values[0])
    ?.mainsnak.datavalue?.value;
}

export function coordinates(entity: Entity): Coordinates {
  const point = claim(entity, "P625") as
    Partial<Coordinates & { globe: string }> | undefined;
  if (
    !point ||
    typeof point.latitude !== "number" ||
    typeof point.longitude !== "number" ||
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    Math.abs(point.latitude) > 90 ||
    Math.abs(point.longitude) > 180 ||
    !point.globe?.endsWith("/Q2")
  ) {
    throw new Error(`${entity.id} has no valid Earth coordinates`);
  }
  return { latitude: point.latitude, longitude: point.longitude };
}

export class Wikimedia {
  private lastRequest = 0;

  constructor(private readonly userAgent: string) {
    if (!userAgent.trim())
      throw new Error(
        "Set WIKIMEDIA_USER_AGENT to a project identifier and contact.",
      );
  }

  private async download(source: string, maxBytes: number): Promise<Buffer> {
    let url = new URL(source);
    for (let redirects = 0; redirects < 4; redirects++) {
      if (
        url.protocol !== "https:" ||
        !ALLOWED_HOSTS.has(url.hostname) ||
        url.port ||
        url.username ||
        url.password
      ) {
        throw new Error("Wikimedia host is outside the allowed source list");
      }
      await delay(Math.max(0, 1_100 - (Date.now() - this.lastRequest)));
      this.lastRequest = Date.now();
      let response: Response;
      try {
        response = await fetch(url, {
          redirect: "manual",
          signal: AbortSignal.timeout(30_000),
          headers: { "user-agent": this.userAgent },
        });
      } catch {
        throw new RetryableRequest("Wikimedia network request failed", 2_000);
      }
      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.has("location")
      ) {
        const location = response.headers.get("location")!;
        await response.body?.cancel();
        url = new URL(location, url);
        continue;
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        if (response.status === 429 || response.status >= 500) {
          const header = response.headers.get("retry-after");
          const retryMs =
            header && /^\d+$/.test(header)
              ? Number(header) * 1_000
              : header
                ? Date.parse(header) - Date.now()
                : 0;
          if (retryMs > 60_000) {
            throw new Error(
              `Wikimedia requested a longer pause (HTTP ${response.status})`,
            );
          }
          throw new RetryableRequest(
            `Wikimedia HTTP ${response.status}`,
            Math.max(retryMs || 0, 2_000),
          );
        }
        throw new Error(`Wikimedia HTTP ${response.status}`);
      }
      if (Number(response.headers.get("content-length")) > maxBytes) {
        await response.body.cancel();
        throw new Error("Wikimedia response exceeds the download size limit");
      }
      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > maxBytes)
            throw new Error(
              "Wikimedia response exceeds the download size limit",
            );
          chunks.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      return Buffer.concat(chunks, size);
    }
    throw new Error("Wikimedia redirected too many times");
  }

  private async retry<T>(get: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await get();
      } catch (error) {
        if (!(error instanceof RetryableRequest) || attempt === 2) throw error;
        await delay(error.delayMs * (attempt + 1));
      }
    }
  }

  private json<T>(base: string, params: Record<string, string>) {
    return this.retry(async () => {
      const raw = await this.download(apiUrl(base, params), 8 * 1024 * 1024);
      const result = JSON.parse(raw.toString("utf8")) as T & {
        error?: { code: string };
      };
      if (result.error?.code === "maxlag")
        throw new RetryableRequest("Wikimedia lag limit", 5_000);
      if (result.error)
        throw new Error(`Wikimedia metadata error: ${result.error.code}`);
      return result;
    });
  }

  async entities(titles: string[]) {
    const lookup: Record<string, string> = titles.every((title) =>
      /^Q\d+$/.test(title),
    )
      ? { ids: titles.join("|") }
      : { sites: "enwiki", titles: titles.join("|") };
    const { entities } = await this.json<{ entities: Record<string, Entity> }>(
      WIKIDATA,
      {
        action: "wbgetentities",
        ...lookup,
        redirects: "yes",
        props: "labels|descriptions|aliases|claims|sitelinks",
        sitefilter: "enwiki",
        languages: "en",
      },
    );
    return Object.values(entities).filter((entity) => /^Q\d+$/.test(entity.id));
  }

  async photo(entity: Entity, filenameOverride?: string) {
    const filename = filenameOverride ?? claim(entity, "P18");
    const category = claim(entity, "P373");
    const preferred =
      typeof filename === "string" && filename
        ? await this.imageMetadata({ titles: `File:${filename}` })
        : [];
    const first = preferred
      .map(this.photoAttribution)
      .find((photo) => photo !== null);
    let photo = first;
    if (
      !photo &&
      !filenameOverride &&
      typeof category === "string" &&
      category
    ) {
      const alternatives = await this.imageMetadata({
        generator: "categorymembers",
        gcmtitle: `Category:${category}`,
        gcmtype: "file",
        gcmlimit: "12",
      });
      photo = alternatives
        .map(this.photoAttribution)
        .find((credit) => credit !== null);
    }
    if (!photo)
      throw new Error("No eligible Commons image and attribution found");
    const { downloadUrl, ...attribution } = photo;
    const buffer = await this.retry(() =>
      this.download(downloadUrl, 12 * 1024 * 1024),
    );
    return { ...attribution, buffer };
  }

  private async imageMetadata(queryParams: Record<string, string>) {
    const { query } = await this.json<{
      query?: { pages: { title: string; imageinfo?: CommonsImage[] }[] };
    }>(COMMONS, {
      action: "query",
      prop: "imageinfo",
      ...queryParams,
      iiprop: "url|extmetadata",
      iiurlwidth: "960",
      iiextmetadatafilter:
        "Artist|Credit|LicenseShortName|LicenseUrl|Attribution|Restrictions",
      formatversion: "2",
    });
    return (query?.pages ?? []).flatMap(
      (page) =>
        page.imageinfo?.map((image) => ({
          ...image,
          filename: page.title.replace(/^File:/, ""),
        })) ?? [],
    );
  }

  private photoAttribution(image: CommonsImage & { filename: string }) {
    const { filename } = image;
    if (!/\.(jpe?g|png|webp)$/i.test(filename)) return null;
    const licenseId = text(image.extmetadata.LicenseShortName?.value);
    const restrictions = text(image.extmetadata.Restrictions?.value);
    const creator = text(image.extmetadata.Artist?.value);
    const credit =
      text(image.extmetadata.Attribution?.value) ||
      text(image.extmetadata.Credit?.value);
    if (!LICENSES.has(licenseId.toUpperCase()) || !creator || restrictions) {
      return null;
    }
    const licenseUrl = new URL(
      image.extmetadata.LicenseUrl?.value || image.descriptionurl,
      COMMONS,
    );
    if (
      !["creativecommons.org", "commons.wikimedia.org"].includes(
        licenseUrl.hostname,
      )
    ) {
      return null;
    }
    licenseUrl.protocol = "https:";
    const original = new URL(image.url);
    original.search = "";
    const sourceUrl = new URL(image.descriptionurl);
    if (
      sourceUrl.protocol !== "https:" ||
      sourceUrl.hostname !== "commons.wikimedia.org"
    ) {
      return null;
    }
    const attribution = [
      filename,
      creator,
      credit,
      licenseId,
      "Resized and converted to WebP",
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      filename,
      downloadUrl: image.thumburl || original.href,
      sourceUrl: sourceUrl.href,
      originalUrl: original.href,
      creator,
      licenseId,
      licenseUrl: licenseUrl.href,
      attribution,
    };
  }
}
