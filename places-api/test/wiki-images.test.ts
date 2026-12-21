import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  ProviderSearchResult,
} from "../src/providers/contracts";
import {
  fillProviderImages,
  needsWikipediaImage,
  withWikipediaImages,
} from "../src/providers/wiki-images";

function place(overrides: Partial<NormalizedProviderPlace> = {}): NormalizedProviderPlace {
  return {
    reference: { provider: "google", providerId: "ChIJ123", providerType: "place" },
    name: "Taj Mahal",
    location: { latitude: 27.1751, longitude: 78.0421 },
    formattedAddress: "Agra",
    categories: ["point_of_interest"],
    attribution: ["Google Maps"],
    ...overrides,
  };
}

const photo = {
  pageId: 1,
  title: "Taj Mahal",
  pageUrl: "https://en.wikipedia.org/?curid=1",
  thumbnailUrl: "https://upload.wikimedia.org/wikipedia/commons/thumb/taj.jpg",
  width: 800,
  height: 600,
  distanceMeters: 12,
};

test("only provider results without a photo are geosearched", () => {
  assert.equal(needsWikipediaImage(place()), true);
  assert.equal(needsWikipediaImage(place({ photoName: "places/ChIJ/photos/abc" })), false);
  assert.equal(needsWikipediaImage(place({ imageUrl: "https://example.test/a.jpg" })), false);
  assert.equal(needsWikipediaImage(place({ location: null })), false);
  assert.equal(
    needsWikipediaImage(place({ location: { latitude: 999, longitude: 0 } })),
    false,
  );
  assert.equal(needsWikipediaImage(place({ name: "   " })), false);
});

test("fillProviderImages keeps Google photos and adds Wikipedia only where missing", async () => {
  const withGooglePhoto = place({
    reference: { provider: "google", providerId: "ChIJGoogle", providerType: "place" },
    photoName: "places/ChIJGoogle/photos/abc",
  });
  const noLocation = place({ location: null });
  const lookedUp: string[] = [];
  const items = [withGooglePhoto, place(), noLocation];

  const filled = await fillProviderImages(
    items,
    {
      photoForPlace: async (target) => {
        lookedUp.push(target.name);
        return photo;
      },
    },
    { budgetMs: 500 },
  );

  assert.deepEqual(lookedUp, ["Taj Mahal"]);
  assert.equal(filled.length, 3);
  assert.equal(filled[0], withGooglePhoto, "Google photo results are untouched");
  assert.equal(filled[1].photoName, undefined);
  assert.equal(filled[1].imageUrl, photo.thumbnailUrl);
  assert.equal(filled[1].imageAttribution, "Wikipedia · Taj Mahal");
  assert.equal(filled[1].imageSourceUrl, photo.pageUrl);
  assert.equal(filled[2], noLocation, "results without coordinates are skipped");
  assert.equal(items[1].imageUrl, undefined, "input array is not mutated");
});

test("fillProviderImages never fails the feed", async () => {
  const items = [place(), place({ name: "Hawa Mahal" })];
  const failing = await fillProviderImages(
    items,
    { photoForPlace: async () => Promise.reject(new Error("wikipedia down")) },
    { budgetMs: 500 },
  );
  assert.equal(failing[0].imageUrl, undefined);
  assert.equal(failing[1].imageUrl, undefined);

  const withoutClient = await fillProviderImages(items, undefined);
  assert.equal(withoutClient[0].imageUrl, undefined);
});

test("fillProviderImages gives up at the budget instead of stalling the feed", async () => {
  const started = Date.now();
  const filled = await fillProviderImages(
    [place()],
    {
      photoForPlace: () => new Promise(() => undefined),
    },
    { budgetMs: 40 },
  );
  assert.ok(Date.now() - started < 1_000, "returns promptly after the budget");
  assert.equal(filled[0].imageUrl, undefined);
});

test("withWikipediaImages decorates reads without changing provider identity", async () => {
  const results: ProviderSearchResult = {
    provider: "google",
    attribution: ["Google Maps"],
    items: [place()],
  };
  const photoCalls: string[] = [];
  const provider: PlacesProvider = {
    id: "google",
    suggest: async () => results,
    discover: async () => results,
    details: async () => place(),
    photo: async (name, width) => {
      photoCalls.push(`${name}:${width}`);
      return { buffer: Buffer.from("x"), contentType: "image/jpeg" };
    },
  };
  const decorated = withWikipediaImages(provider, {
    photoForPlace: async () => photo,
  });

  assert.equal(decorated.id, "google");
  const discovered = await decorated.discover("q", "s", "u");
  assert.equal(discovered.items[0].imageUrl, photo.thumbnailUrl);
  assert.equal(discovered.provider, "google");
  const detail = await decorated.details("place", "ChIJ123", "s", "u");
  assert.equal(detail.imageUrl, photo.thumbnailUrl);
  await decorated.photo?.("places/ChIJ123/photos/abc", 800);
  assert.deepEqual(photoCalls, ["places/ChIJ123/photos/abc:800"]);
});

test("withWikipediaImages passes through untouched when no client is configured", () => {
  const provider: PlacesProvider = {
    id: "google",
    suggest: async () => ({ provider: "google", attribution: [], items: [] }),
    discover: async () => ({ provider: "google", attribution: [], items: [] }),
    details: async () => place(),
  };
  assert.equal(withWikipediaImages(provider, undefined), provider);
});
