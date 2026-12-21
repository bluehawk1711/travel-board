import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createApp } from "../src/app";
import { Catalog } from "../src/catalog";
import { CatalogCache } from "../src/cache";
import type { CatalogDatabase } from "../src/db/connection";
import type { CatalogManagementDatabase } from "../src/management";
import { upsertPlace } from "../scripts/publish-places";
import type { PreparedPlace } from "../scripts/prepare-places";
import {
  categories,
  cities,
  countries,
  placeImages,
  places,
  regions,
} from "../src/db/schema";

const database = new PGlite({ extensions: { pg_trgm } });
const db = drizzle(database);
const catalog = new Catalog(db);
const key = "isolated-catalog-management-key";
const actorId = randomUUID();
const adminHeaders = {
  authorization: `Bearer ${key}`,
  "x-catalog-actor": actorId,
};
const app = createApp(catalog, false, {
  db: db as unknown as CatalogManagementDatabase,
  key,
});
let publishedId: string;
let draftId: string;

before(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  const [country] = await db
    .insert(countries)
    .values({ name: "India", isoCode: "IN", slug: "india" })
    .returning();
  const [region] = await db
    .insert(regions)
    .values({ name: "Rajasthan", slug: "rajasthan", countryId: country.id })
    .returning();
  const [city] = await db
    .insert(cities)
    .values({
      name: "Jaipur",
      slug: "jaipur",
      countryId: country.id,
      regionId: region.id,
      latitude: 26.91,
      longitude: 75.79,
    })
    .returning();
  const [category] = await db
    .insert(categories)
    .values({ name: "Monuments", slug: "monuments" })
    .returning();
  const parents = {
    cityId: city.id,
    regionId: region.id,
    countryId: country.id,
    categoryId: category.id,
  };
  const [published, draft] = await db
    .insert(places)
    .values([
      {
        ...parents,
        name: "Hawa Mahal",
        slug: "hawa-mahal",
        searchAliases: "Palace of Winds",
        latitude: 26.92,
        longitude: 75.83,
        featured: true,
        published: true,
      },
      {
        ...parents,
        name: "Unpublished",
        slug: "unpublished",
        latitude: 26.91,
        longitude: 75.82,
      },
      {
        ...parents,
        name: "Amber Fort",
        slug: "amber-fort",
        searchAliases: "Amer Fort",
        latitude: 26.99,
        longitude: 75.85,
        published: true,
      },
    ])
    .returning();
  publishedId = published.id;
  draftId = draft.id;
  await db.insert(placeImages).values({
    placeId: publishedId,
    storageKey: "test/hawa-mahal.webp",
    publicUrl: "https://example.invalid/hawa-mahal.webp",
    sourceUrl: "https://example.invalid/source",
    creator: "Fixture photographer",
    licenseId: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    attribution: "Explicit test fixture",
    width: 800,
    height: 600,
    sizeBytes: 100_000,
    primary: true,
  });
});

after(async () => {
  await app.close();
  await database.close();
});

test("staff can correct photo credits and promote an existing photo", async () => {
  const [parent] = await db.select().from(places).where(eq(places.id, draftId));
  const [place] = await db
    .insert(places)
    .values({
      name: "Photo review fixture",
      slug: "photo-review-fixture",
      wikidataId: "Q999999999",
      published: true,
      categoryId: parent.categoryId,
      cityId: parent.cityId,
      regionId: parent.regionId,
      countryId: parent.countryId,
      latitude: parent.latitude,
      longitude: parent.longitude,
      primaryImageUrl: "https://example.invalid/original.webp",
    })
    .returning();
  const image = {
    placeId: place.id,
    sourceUrl: "https://example.invalid/source",
    creator: "Photographer",
    licenseId: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    attribution: "Fixture photo",
    width: 800,
    height: 600,
    sizeBytes: 100_000,
  };
  const [original, candidate] = await db
    .insert(placeImages)
    .values([
      {
        ...image,
        storageKey: "review/original",
        publicUrl: "https://example.invalid/original.webp",
        primary: true,
      },
      {
        ...image,
        storageKey: "review/candidate",
        publicUrl: "https://example.invalid/candidate.webp",
      },
    ])
    .returning();
  const path = `/internal/catalog/places/${place.id}/photos`;
  assert.equal((await app.inject(path)).statusCode, 401);
  const list = await app.inject({ url: path, headers: adminHeaders });
  assert.equal(list.statusCode, 200);
  assert.deepEqual(
    list.json<{ items: { id: string }[] }>().items.map((row) => row.id),
    [original.id, candidate.id],
  );
  const patch = (url: string, payload: object) =>
    app.inject({ method: "PATCH", url, headers: adminHeaders, payload });
  assert.equal(
    (await patch(`${path}/${candidate.id}`, { sourceUrl: "not a URL" }))
      .statusCode,
    400,
  );
  assert.equal(
    (
      await patch(
        `/internal/catalog/places/${draftId}/photos/${candidate.id}`,
        { makePrimary: true },
      )
    ).statusCode,
    404,
  );

  const publicPhotos = `/places/${place.id}/photos`;
  assert.equal(
    (await app.inject(publicPhotos)).json<{ id: string }[]>()[0].id,
    original.id,
  );
  assert.equal(
    (
      await patch(`${path}/${candidate.id}`, {
        attribution: "Corrected credit",
        makePrimary: true,
      })
    ).statusCode,
    200,
  );
  const photos = (await app.inject(publicPhotos)).json<
    { id: string; attribution: string; primary: boolean }[]
  >();
  assert.equal(photos[0].id, candidate.id);
  assert.equal(photos[0].attribution, "Corrected credit");
  assert.equal(photos.filter((photo) => photo.primary).length, 1);
  assert.equal(
    (await app.inject(`/places/${place.id}`)).json<{
      primaryImageUrl: string;
    }>().primaryImageUrl,
    candidate.publicUrl,
  );
  const prepared: PreparedPlace = {
    country: "IN",
    region: "Rajasthan",
    city: "Jaipur",
    category: "Monuments",
    cityArticle: "Jaipur",
    placeArticle: "Fixture",
    latitude: parent.latitude,
    longitude: parent.longitude,
    cityCoordinates: { latitude: parent.latitude, longitude: parent.longitude },
    wikidataId: "Q999999999",
    name: place.name,
    shortDescription: null,
    aliases: [],
    image: {
      ...image,
      hash: "import-hash-fixture",
      filename: "review.webp",
      originalUrl: image.sourceUrl,
    },
  };
  const importDb = db as unknown as CatalogDatabase;
  await upsertPlace(importDb, prepared, {
    storageKey: original.storageKey,
    publicUrl: original.publicUrl,
  });
  await upsertPlace(importDb, prepared, {
    storageKey: candidate.storageKey,
    publicUrl: candidate.publicUrl,
  });
  const [retained] = await db
    .select()
    .from(placeImages)
    .where(eq(placeImages.id, candidate.id));
  assert.equal(retained.primary, true);
  assert.equal(retained.attribution, "Corrected credit");
  const audit = await app.inject({
    url: "/internal/catalog/audit",
    headers: adminHeaders,
  });
  assert.ok(
    audit
      .json<{ items: { targetId: string; actorId: string }[] }>()
      .items.some(
        (row) => row.targetId === candidate.id && row.actorId === actorId,
      ),
  );
  await db.delete(places).where(eq(places.id, place.id));
  await db.delete(cities).where(eq(cities.slug, "jaipur-in"));
});

test("catalog staff can create, publish and archive records with immediate search results and a durable audit", async () => {
  const path = "/internal/catalog";
  const input = { name: "Garden studies", slug: "garden-studies" };
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: `${path}/categories`,
        payload: input,
      })
    ).statusCode,
    401,
  );
  const request = (method: "POST" | "PATCH", url: string, payload: object) =>
    app.inject({
      method,
      url: `${path}/${url}`,
      headers: adminHeaders,
      payload,
    });
  const category = await request("POST", "categories", input);
  assert.equal(category.statusCode, 201);
  const categoryId = category.json<{ id: string }>().id;
  const [oldCity] = await db.select().from(cities).limit(1);
  const draft = {
    countryId: oldCity.countryId,
    regionId: oldCity.regionId,
    cityId: oldCity.id,
    categoryId,
    name: "Garden observatory",
    slug: "garden-observatory",
    latitude: 26.94,
    longitude: 75.84,
  };
  const search = () =>
    app.inject({ method: "GET", url: "/places/search?q=Garden%20observatory" });
  assert.deepEqual((await search()).json<{ items: unknown[] }>().items, []);
  assert.equal(
    (await request("POST", "places", { ...draft, latitude: 150 })).statusCode,
    400,
  );
  assert.equal(
    (await request("POST", "places", { ...draft, cityId: randomUUID() }))
      .statusCode,
    409,
  );
  const place = await request("POST", "places", draft);
  assert.equal(place.statusCode, 201);
  const placeId = place.json<{ id: string }>().id;
  assert.deepEqual((await search()).json<{ items: unknown[] }>().items, []);
  assert.equal(
    (
      await request("PATCH", `places/${placeId}`, {
        latitude: 26.95,
        published: true,
      })
    ).statusCode,
    200,
  );
  const publicResult = (await search()).json<{
    items: { id: string; latitude: number }[];
  }>();
  assert.equal(publicResult.items[0].id, placeId);
  assert.equal(publicResult.items[0].latitude, 26.95);
  assert.equal(
    (await request("PATCH", `categories/${categoryId}`, { active: false }))
      .statusCode,
    200,
  );
  assert.deepEqual((await search()).json<{ items: unknown[] }>().items, []);
  const audit = await app.inject({
    method: "GET",
    url: `${path}/audit`,
    headers: adminHeaders,
  });
  const actions = audit.json<{
    items: { actorId: string; targetId: string }[];
  }>().items;
  assert.equal(
    actions.filter(
      (action) => action.actorId === actorId && action.targetId === placeId,
    ).length,
    2,
  );
});

async function get(url: string, expectedStatus = 200) {
  const response = await app.inject({ method: "GET", url });
  assert.equal(response.statusCode, expectedStatus, response.payload);
  return response.json();
}

test("reports health and schema readiness after applying the migration", async () => {
  assert.deepEqual(await get("/health"), { status: "ok" });
  assert.deepEqual(await get("/ready"), { status: "ready" });
});

test("lists only published places and sorts pages deterministically", async () => {
  const first = await get("/places?limit=1");
  assert.equal(first.items[0].name, "Hawa Mahal");
  assert.equal(first.nextOffset, 1);
  const second = await get("/places?limit=1&offset=1");
  assert.equal(second.items[0].name, "Amber Fort");
  assert.equal(second.nextOffset, null);
  assert.deepEqual(
    (await get("/places/featured")).items.map(
      (place: { name: string }) => place.name,
    ),
    ["Hawa Mahal"],
  );
});

test("matches normalized prefixes, aliases, basic typos and geographic filters", async () => {
  assert.equal(
    (await get("/places/autocomplete?q=%20HAWA%20")).items[0].id,
    publishedId,
  );
  assert.equal(
    (await get("/places/search?q=palace%20of%20winds")).items[0].id,
    publishedId,
  );
  assert.equal(
    (await get("/places/search?q=hawa%20mahl")).items[0].id,
    publishedId,
  );
  const filtered = await get(
    "/places/search?q=jaipur&country=in&region=rajasthan&city=jaipur&category=monuments",
  );
  assert.equal(filtered.items.length, 2);
  assert.deepEqual((await get("/places?city=delhi")).items, []);
});

test("validates and applies nearby and viewport filters", async () => {
  const nearby = await get("/places/nearby?lat=26.92&lng=75.83&radius=1000");
  assert.equal(nearby.items.length, 1);
  assert.equal(nearby.items[0].id, publishedId);
  assert(nearby.items[0].distanceMeters < 1);
  assert.equal(
    (await get("/places?west=75.80&east=75.84&south=26.90&north=26.93")).items
      .length,
    1,
  );
  assert.equal(
    (await get("/places?west=170&east=-170&south=-90&north=90")).items.length,
    0,
  );
  await get("/places/nearby?lat=100&lng=75", 400);
  await get("/places/search", 400);
  await get("/places?west=75", 400);
  await get("/places?west=75&east=76&south=30&north=26", 400);
  await get("/places?limit=1000", 400);
});

test("serves visible details, photo attribution and geography", async () => {
  assert.match(
    (await get(`/places/${publishedId}`)).navigationUrl,
    /destination=26\.92,75\.83/,
  );
  assert.equal(
    (await get(`/places/${publishedId}/photos`))[0].creator,
    "Fixture photographer",
  );
  await get(`/places/${draftId}`, 404);
  await get(`/places/${draftId}/photos`, 404);
  assert.equal((await get("/cities/jaipur")).name, "Jaipur");
  assert.equal((await get("/states")).items[0].name, "Rajasthan");
  assert.equal((await get("/countries")).items[0].isoCode, "IN");
  assert.equal((await get("/categories")).items[0].slug, "monuments");
});

test("fills missing catalog photos and detail covers from Wikipedia", async () => {
  const [amber] = await db
    .select()
    .from(places)
    .where(eq(places.slug, "amber-fort"));
  const wikiCatalog = new Catalog(db, {
    photoForPlace: async () => ({
      pageId: 501,
      title: "Amber Fort",
      pageUrl: "https://en.wikipedia.org/?curid=501",
      thumbnailUrl:
        "https://upload.wikimedia.org/wikipedia/commons/thumb/amber-fort.jpg",
      width: 800,
      height: 600,
      distanceMeters: 15,
    }),
  });
  const detail = await wikiCatalog.detail(amber.id);
  assert.equal(
    detail.place?.primaryImageUrl,
    "https://upload.wikimedia.org/wikipedia/commons/thumb/amber-fort.jpg",
  );
  const { photos } = await wikiCatalog.photos(amber.id);
  assert.ok(photos);
  assert.equal(photos[0].id, "wikipedia:501");
  assert.equal(photos[0].publicUrl, detail.place?.primaryImageUrl);
  assert.equal(photos[0].attribution, "Wikipedia · Amber Fort");
  assert.equal(photos[0].sourceUrl, "https://en.wikipedia.org/?curid=501");
  assert.equal(photos[0].primary, true);
  assert.equal(photos[0].width, 800);
  assert.equal(photos[0].height, 600);
});

test("evicts stale visibility results after an update", async () => {
  await get(`/places/${publishedId}`);
  await db
    .update(places)
    .set({ published: false })
    .where(eq(places.id, publishedId));
  catalog.invalidate();
  await get(`/places/${publishedId}`, 404);
  assert.deepEqual((await get("/places/featured")).items, []);
});

test("reports import readiness and attaches or detaches catalog photos", async () => {
  const reportPath = "/internal/catalog/import-report";
  assert.equal((await app.inject(reportPath)).statusCode, 401);
  const report = await app.inject({ url: reportPath, headers: adminHeaders });
  assert.equal(report.statusCode, 200);
  assert.ok(
    report.json<{ places: { total: number } }>().places.total >= 3,
  );
  assert.ok(
    report.json<{ places: { missingPrimaryPhoto: number } }>().places
      .missingPrimaryPhoto >= 1,
  );

  const [city] = await db.select().from(cities).limit(1);
  const [category] = await db.select().from(categories).limit(1);
  const [place] = await db
    .insert(places)
    .values({
      countryId: city.countryId,
      regionId: city.regionId,
      cityId: city.id,
      categoryId: category.id,
      name: "Photo operations",
      slug: `photo-operations-${randomUUID().slice(0, 8)}`,
      latitude: 26.9,
      longitude: 75.8,
      published: true,
    })
    .returning();
  const path = `/internal/catalog/places/${place.id}/photos`;
  const photo = {
    publicUrl: `https://example.invalid/ops/${place.id}.webp`,
    sourceUrl: "https://example.invalid/source",
    creator: "Operations photographer",
    licenseId: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    attribution: "Operations fixture",
    width: 1200,
    height: 800,
    sizeBytes: 200_000,
    makePrimary: true,
  };
  assert.equal(
    (await app.inject({ method: "POST", url: path, payload: photo })).statusCode,
    401,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: path,
        headers: adminHeaders,
        payload: { ...photo, publicUrl: "http://insecure.invalid/image.webp" },
      })
    ).statusCode,
    400,
  );
  const created = await app.inject({
    method: "POST",
    url: path,
    headers: adminHeaders,
    payload: photo,
  });
  assert.equal(created.statusCode, 201, created.payload);
  const photoId = created.json<{ id: string }>().id;
  assert.equal(
    (
      await db
        .select({ url: places.primaryImageUrl })
        .from(places)
        .where(eq(places.id, place.id))
    )[0].url,
    photo.publicUrl,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: path,
        headers: adminHeaders,
        payload: photo,
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await app.inject(`/places/${place.id}/photos`)).json<{ id: string }[]>()[0]
      .id,
    photoId,
  );

const deleted = await app.inject({
    method: "DELETE",
    url: `${path}/${photoId}`,
    headers: adminHeaders,
  });
  assert.equal(deleted.statusCode, 200);
  assert.equal(
    (await app.inject(`/places/${place.id}/photos`)).json<unknown[]>().length,
    0,
  );
  assert.equal(
    (
      await db
        .select({ url: places.primaryImageUrl })
        .from(places)
        .where(eq(places.id, place.id))
    )[0].url,
    null,
  );
  assert.equal(
    (
      await app.inject({
        method: "DELETE",
        url: `${path}/${photoId}`,
        headers: adminHeaders,
      })
    ).statusCode,
    404,
  );
  const audit = await app.inject({
    url: "/internal/catalog/audit",
    headers: adminHeaders,
  });
  assert.ok(
    audit
      .json<{ items: { targetId: string; action: string }[] }>()
      .items.some((row) => row.targetId === photoId && row.action === "photo_removed"),
  );
  await db.delete(places).where(eq(places.id, place.id));
});

test("catalog caching is disabled and every read executes its loader", async () => {
  const cache = new CatalogCache(1_024);
  let calls = 0;
  const load = async () => ({ count: ++calls });
  assert.deepEqual(await cache.read("a", 100, load), { count: 1 });
  assert.deepEqual(await cache.read("a", 100, load), { count: 2 });
  await assert.rejects(
    cache.read("b", 100, async () => {
      throw new Error("database unavailable");
    }),
  );
  assert.deepEqual(await cache.read("b", 100, load), { count: 3 });
});

test("fills missing feed photos from Wikipedia and writes them back", async () => {
  const [city] = await db.select().from(cities).limit(1);
  const [category] = await db.select().from(categories).limit(1);
  const [created] = await db
    .insert(places)
    .values({
      countryId: city.countryId,
      regionId: city.regionId,
      cityId: city.id,
      categoryId: category.id,
      name: "Amber Fort",
      slug: `amber-feed-${randomUUID().slice(0, 8)}`,
      latitude: 26.9855,
      longitude: 75.8513,
      published: true,
    })
    .returning();
  const thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/amber-feed.jpg";
  const requested: string[] = [];
  const wikiCatalog = new Catalog(db, {
    photoForPlace: async (target) => {
      requested.push(target.name);
      return {
        pageId: 77,
        title: target.name,
        pageUrl: "https://en.wikipedia.org/?curid=77",
        thumbnailUrl: thumb,
        width: 800,
        height: 600,
        distanceMeters: 10,
      };
    },
  });

  const { items } = await wikiCatalog.list({}, "list");
  const filled = items.find((item) => item.id === created.id);
  assert.ok(filled, "the new place is on the feed");
  assert.equal(filled.primaryImageUrl, thumb);
  assert.ok(requested.includes("Amber Fort"));

  const [stored] = await db
    .select()
    .from(places)
    .where(eq(places.id, created.id));
  assert.equal(
    stored.primaryImageUrl,
    thumb,
    "the resolved URL is persisted so later pages skip Wikipedia",
  );

  // Second read comes straight from the stored column: no further lookup.
  const before = requested.length;
  const reread = await wikiCatalog.list({}, "list");
  assert.equal(
    reread.items.find((item) => item.id === created.id)?.primaryImageUrl,
    thumb,
  );
  assert.equal(requested.length, before);
});
