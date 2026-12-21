import assert from "node:assert/strict";
import { test } from "node:test";
import { WikipediaGeoSearch } from "../src/wikipedia";

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("Wikipedia GeoSearch uses free page thumbnails and picks the matching nearby article", async () => {
  let calls = 0;
  let requestedUrl = "";
  let requestedUserAgent = "";
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    requestedUrl = input instanceof URL ? input.toString() : String(input);
    requestedUserAgent = new Headers(init?.headers).get("user-agent") ?? "";
    return jsonResponse({
      query: {
        pages: [
          {
            pageid: 1,
            title: "Jaipur",
            coordinates: [{ lat: 26.91, lon: 75.79 }],
            thumbnail: {
              source: "https://upload.wikimedia.org/wikipedia/commons/thumb/jaipur.jpg",
              width: 800,
              height: 600,
            },
          },
          {
            pageid: 2,
            title: "Hawa Mahal",
            coordinates: [{ lat: 26.9239, lon: 75.8267 }],
            thumbnail: {
              source: "https://upload.wikimedia.org/wikipedia/commons/thumb/hawa-mahal.jpg",
              width: 640,
              height: 480,
            },
          },
        ],
      },
    });
  }) as typeof fetch;
  const wiki = new WikipediaGeoSearch({ fetcher, userAgent: "OutscoutTest/1.0 (catalog tests)" });
  const place = { name: "Hawa Mahal", latitude: 26.9239, longitude: 75.8267 };
  const first = await wiki.photoForPlace(place);
  assert.ok(first);
  assert.equal(first.pageId, 2);
  assert.equal(first.title, "Hawa Mahal");
  assert.equal(
    first.thumbnailUrl,
    "https://upload.wikimedia.org/wikipedia/commons/thumb/hawa-mahal.jpg",
  );
  assert.equal(first.width, 640);
  assert.equal(first.height, 480);
  assert.equal(first.pageUrl, "https://en.wikipedia.org/?curid=2");
  assert.equal(first.distanceMeters < 1, true);

  const url = new URL(requestedUrl);
  assert.equal(url.origin + url.pathname, "https://en.wikipedia.org/w/api.php");
  assert.equal(url.searchParams.get("action"), "query");
  assert.equal(url.searchParams.get("generator"), "geosearch");
  assert.equal(url.searchParams.get("ggscoord"), "26.9239|75.8267");
  assert.equal(url.searchParams.get("ggsradius"), "10000");
  assert.equal(url.searchParams.get("ggslimit"), "20");
  assert.equal(url.searchParams.get("prop"), "coordinates|pageimages");
  assert.equal(url.searchParams.get("piprop"), "thumbnail|name");
  assert.equal(url.searchParams.get("pithumbsize"), "800");
  assert.equal(url.searchParams.get("pilimit"), "20");
  assert.equal(url.searchParams.get("pilicense"), "free");
  assert.equal(url.searchParams.get("format"), "json");
  assert.equal(url.searchParams.get("formatversion"), "2");
  assert.equal(requestedUserAgent, "OutscoutTest/1.0 (catalog tests)");

  const second = await wiki.photoForPlace(place);
  assert.deepEqual(second, first);
  assert.equal(calls, 1);
});

test("Wikipedia GeoSearch rejects unrelated pages, non-free thumbnails and caches misses", async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls += 1;
    return jsonResponse({
      query: {
        pages: [
          {
            pageid: 10,
            title: "Jaipur",
            coordinates: [{ lat: 26.9, lon: 75.8 }],
            thumbnail: { source: "https://upload.wikimedia.org/wikipedia/commons/jaipur.jpg" },
          },
          {
            pageid: 11,
            title: "Curious Café",
            coordinates: [{ lat: 26.9, lon: 75.8 }],
            thumbnail: { source: "http://upload.wikimedia.org/wikipedia/commons/curious.jpg" },
          },
        ],
      },
    });
  }) as typeof fetch;
  let now = 1_000;
  const wiki = new WikipediaGeoSearch({ fetcher, now: () => now });
  const place = { name: "Curious Café", latitude: 26.9, longitude: 75.8 };
  assert.equal(await wiki.photoForPlace(place), null);
  assert.equal(await wiki.photoForPlace(place), null);
  assert.equal(calls, 1);

  now += 11 * 60_000;
  assert.equal(await wiki.photoForPlace(place), null);
  assert.equal(calls, 2);
});

test("Wikipedia GeoSearch never fails the caller when the upstream request fails", async () => {
  const fetcher = (async () => {
    throw new Error("network unavailable");
  }) as typeof fetch;
  const wiki = new WikipediaGeoSearch({ fetcher });
  assert.equal(
    await wiki.photoForPlace({ name: "Hawa Mahal", latitude: 26.9239, longitude: 75.8267 }),
    null,
  );
});
