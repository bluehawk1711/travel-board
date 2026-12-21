import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app";
import { serviceConfig } from "../src/config";
import { GooglePlacesProvider } from "../src/providers/google";
import {
  ProviderQuotaExceededError,
  ProviderUnavailableError,
} from "../src/providers/errors";

const sessionId = "9d6c795e-8b27-4cb7-9b73-3dfcc74d0302";
const userId = "3f0e4422-793d-4d63-9c68-3ab124ca9981";
const result = {
  id: "ChIJ1w5j0QWb5zsR5jgK9ZjEW7M",
  displayName: { text: "Hawa Mahal" },
  formattedAddress: "Hawa Mahal Rd, Jaipur, Rajasthan, India",
  location: { latitude: 26.9239, longitude: 75.8267 },
  primaryType: "tourist_attraction",
  types: ["tourist_attraction", "point_of_interest"],
};

function makeProvider(
  fetcher: typeof fetch = async () => Response.json({ places: [] }),
  reserveRequest: (
    userId: string,
    operation: "suggest" | "discover" | "nearby" | "details",
  ) => Promise<boolean> = async () => true,
) {
  return new GooglePlacesProvider({
    apiKey: "server-only-google-key",
    reserveRequest,
    fetcher,
  });
}

test("Google Autocomplete uses New API field masks and one user-scoped token", async () => {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const provider = makeProvider(async (input, init) => {
    calls.push({ url: new URL(String(input)), init: init ?? {} });
    return Response.json({
      suggestions: [
        {
          placePrediction: {
            placeId: result.id,
            text: { text: "Hawa Mahal, Jaipur" },
            structuredFormat: {
              mainText: { text: "Hawa Mahal" },
              secondaryText: { text: "Jaipur, Rajasthan" },
            },
            types: ["tourist_attraction"],
          },
        },
        { queryPrediction: { text: { text: "Hawa Mahal history" } } },
      ],
    });
  });

  const response = await provider.suggest("Hawa Mahal", sessionId, userId, {
    latitude: 26.9239,
    longitude: 75.8267,
    radiusMeters: 15_000,
    countryCodeIso2: "IN",
    language: "en-IN",
  });
  const headers = new Headers(calls[0].init.headers);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(
    calls[0].url.href,
    "https://places.googleapis.com/v1/places:autocomplete",
  );
  assert.equal(headers.get("X-Goog-Api-Key"), "server-only-google-key");
  assert.match(
    headers.get("X-Goog-FieldMask") ?? "",
    /suggestions\.placePrediction\.placeId/,
  );
  assert.doesNotMatch(headers.get("X-Goog-FieldMask") ?? "", /\*/);
  assert.equal(body.input, "Hawa Mahal");
  assert.equal(body.regionCode, "in");
  assert.equal(body.languageCode, "en-IN");
  assert.match(body.sessionToken, /^[0-9a-f-]{36}$/i);
  assert.notEqual(body.sessionToken, sessionId);
  assert.deepEqual(response.items[0], {
    reference: {
      provider: "google",
      providerId: result.id,
      providerType: "place",
    },
    name: "Hawa Mahal",
    location: null,
    formattedAddress: "Jaipur, Rajasthan",
    categories: ["tourist_attraction"],
    attribution: ["Google Maps"],
  });
  assert.equal(response.items.length, 1);
});

test("Google session tokens remain stable for one user and differ across users", async () => {
  const tokens: string[] = [];
  const provider = makeProvider(async (_input, init) => {
    tokens.push(JSON.parse(String(init?.body)).sessionToken as string);
    return Response.json({ suggestions: [] });
  });
  await provider.suggest("haw", sessionId, userId);
  await provider.suggest("hawa", sessionId, userId);
  await provider.suggest(
    "haw",
    "9d6c795e-8b27-4cb7-9b73-3dfcc74d0302",
    "7f14e56f-5353-4f71-98dc-cde1c201b2cf",
  );
  assert.equal(tokens[0], tokens[1]);
  assert.notEqual(tokens[0], tokens[2]);
});

test("Google Text Search and Nearby Search use bounded requests and normalize transient results", async () => {
  const calls: Array<{
    url: URL;
    body: Record<string, unknown>;
    headers: Headers;
  }> = [];
  const provider = makeProvider(async (input, init) => {
    calls.push({
      url: new URL(String(input)),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      headers: new Headers(init?.headers),
    });
    return Response.json({ places: [result] });
  });

  const textSearch = await provider.discover(
    "palaces in Jaipur",
    sessionId,
    userId,
    {
      latitude: 26.9,
      longitude: 75.8,
      maxResults: 8,
    },
  );
  const nearby = await provider.nearby!(
    ["tourist_attraction", "museum"],
    sessionId,
    userId,
    {
      latitude: 26.9,
      longitude: 75.8,
      radiusMeters: 4_000,
      maxResults: 6,
    },
  );

  assert.equal(
    calls[0].url.href,
    "https://places.googleapis.com/v1/places:searchText",
  );
  assert.equal(calls[0].body.pageSize, 8);
  assert.equal(
    calls[0].headers.get("X-Goog-FieldMask"),
    "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types,places.addressComponents,places.photos,nextPageToken",
  );
  assert.deepEqual(calls[0].body.locationBias, {
    circle: { center: { latitude: 26.9, longitude: 75.8 }, radius: 50_000 },
  });
  assert.equal(
    calls[1].url.href,
    "https://places.googleapis.com/v1/places:searchNearby",
  );
  assert.deepEqual(calls[1].body.includedTypes, [
    "tourist_attraction",
    "museum",
  ]);
  assert.equal(calls[1].body.maxResultCount, 6);
  assert.equal(
    calls[1].headers.get("X-Goog-FieldMask"),
    "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types,places.addressComponents,places.photos",
  );
  assert.equal(textSearch.items[0].name, "Hawa Mahal");
  assert.deepEqual(textSearch.items[0].categories, [
    "tourist_attraction",
    "point_of_interest",
  ]);
  assert.deepEqual(nearby.attribution, ["Google Maps"]);
});

test("Google Place Details terminates the scoped Autocomplete session", async () => {
  const calls: Array<{ url: URL; headers: Headers; token?: string }> = [];
  const provider = makeProvider(async (input, init) => {
    const requestBody = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined;
    calls.push({
      url: new URL(String(input)),
      headers: new Headers(init?.headers),
      token:
        typeof requestBody?.sessionToken === "string"
          ? requestBody.sessionToken
          : undefined,
    });
    return Response.json(result);
  });
  await provider.suggest("Hawa Mahal", sessionId, userId);
  const details = await provider.details("place", result.id, sessionId, userId);
  assert.equal(calls[1].url.pathname, `/v1/places/${result.id}`);
  assert.equal(calls[1].url.searchParams.get("sessionToken"), calls[0].token);
  assert.equal(
    calls[1].headers.get("X-Goog-FieldMask"),
    "id,displayName,formattedAddress,location,viewport,primaryType,primaryTypeDisplayName,types,addressComponents,photos,rating,userRatingCount,priceLevel,websiteUri,nationalPhoneNumber,regularOpeningHours,currentOpeningHours,googleMapsUri,editorialSummary,reviews,businessStatus,utcOffsetMinutes",
  );
  assert.equal(details.name, "Hawa Mahal");
  assert.equal(details.reference.providerType, "place");
});

test("Google Place Details normalizes the full detail payload", async () => {
  const provider = makeProvider(async () =>
    Response.json({
      ...result,
      primaryTypeDisplayName: { text: "Historic palace", languageCode: "en" },
      rating: 4.6,
      userRatingCount: 128_441,
      priceLevel: "PRICE_LEVEL_MODERATE",
      websiteUri: "https://example.com/visit",
      nationalPhoneNumber: "+91 141 220 0000",
      googleMapsUri: "https://maps.google.com/?cid=123",
      editorialSummary: { text: "An 18th century palace in Jaipur.", languageCode: "en" },
      regularOpeningHours: {
        weekdayDescriptions: [
          "Monday: 9:00 AM – 4:00 PM",
          "Tuesday: 9:00 AM – 4:00 PM",
        ],
      },
      currentOpeningHours: { openNow: true, weekdayDescriptions: ["9:00 AM – 4:00 PM"] },
      photos: [
        {
          name: `places/${result.id}/photos/AkPY1h5NqQ`,
          authorAttributions: [{ displayName: "Traveler One" }],
        },
        { name: `places/${result.id}/photos/BkQ91h5NqQ` },
      ],
      reviews: [
        {
          authorAttribution: { displayName: "Aarav S." },
          rating: 5,
          text: { text: "Stunning at sunrise." },
          relativePublishTimeDescription: "2 months ago",
          publishTime: "2026-10-01T09:00:00Z",
        },
        { authorAttribution: { displayName: "No text" }, rating: 2 },
      ],
    }),
  );

  const details = await provider.details("place", result.id, sessionId, userId);

  assert.equal(details.rating, 4.6);
  assert.equal(details.userRatingCount, 128_441);
  assert.equal(details.priceLevel, "PRICE_LEVEL_MODERATE");
  assert.equal(details.websiteUri, "https://example.com/visit");
  assert.equal(details.phone, "+91 141 220 0000");
  assert.equal(details.googleMapsUri, "https://maps.google.com/?cid=123");
  assert.equal(details.primaryTypeDisplayName, "Historic palace");
  assert.equal(details.editorialSummary, "An 18th century palace in Jaipur.");
  assert.equal(details.openingHours, "Monday: 9:00 AM – 4:00 PM\nTuesday: 9:00 AM – 4:00 PM");
  assert.equal(details.openNow, true);
  assert.equal(details.todayHours, "9:00 AM – 4:00 PM");
  assert.equal(details.photoName, `places/${result.id}/photos/AkPY1h5NqQ`);
  assert.deepEqual(details.photoNames, [
    `places/${result.id}/photos/AkPY1h5NqQ`,
    `places/${result.id}/photos/BkQ91h5NqQ`,
  ]);
  assert.equal(details.photoAttribution, "Traveler One");
  assert.equal(details.reviews?.length, 1);
  assert.deepEqual(details.reviews?.[0], {
    text: "Stunning at sunrise.",
    author: "Aarav S.",
    rating: 5,
    publishedAt: "2026-10-01T09:00:00Z",
    relativeTime: "2 months ago",
  });
});

test("Google request caps and malformed provider responses fail closed", async () => {
  let calls = 0;
  const exhausted = makeProvider(
    async () => {
      calls += 1;
      return Response.json({ places: [] });
    },
    async () => false,
  );
  await assert.rejects(
    exhausted.discover("Jaipur", sessionId, userId),
    ProviderQuotaExceededError,
  );
  assert.equal(calls, 0);

  const malformed = makeProvider(async () =>
    Response.json({ id: "bad/name", displayName: { text: "Place" } }),
  );
  await assert.rejects(
    malformed.details("place", "bad_name", sessionId, userId),
    ProviderUnavailableError,
  );
});

test("Google request reservations include the authenticated user and operation", async () => {
  const reservations: Array<{ userId: string; operation: string }> = [];
  const provider = new GooglePlacesProvider({
    apiKey: "server-only-google-key",
    reserveRequest: async (reservedUserId, operation) => {
      reservations.push({ userId: reservedUserId, operation });
      return true;
    },
    fetcher: async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("places:autocomplete")) {
        return Response.json({ suggestions: [] });
      }
      if (path.endsWith(result.id)) return Response.json(result);
      return Response.json({ places: [] });
    },
  });
  const options = { latitude: 26.9, longitude: 75.8, radiusMeters: 5_000 };

  await provider.suggest("museum", sessionId, userId);
  await provider.discover("museum", sessionId, userId);
  await provider.nearby(["museum"], sessionId, userId, options);
  await provider.details("place", result.id, sessionId, userId);

  assert.deepEqual(reservations, [
    { userId, operation: "suggest" },
    { userId, operation: "discover" },
    { userId, operation: "nearby" },
    { userId, operation: "details" },
  ]);
});

test("Google gateway is authenticated, no-store, and never caches provider results", async () => {
  const provider = makeProvider(async () =>
    Response.json({ places: [result] }),
  );
  const app = createApp({} as never, false, undefined, {
    provider,
    key: "internal-test-key",
  });
  await app.ready();
  const response = await app.inject({
    method: "POST",
    url: "/internal/providers/google/discover",
    headers: {
      authorization: "Bearer internal-test-key",
      "x-outscout-user": userId,
    },
    payload: { query: "Hawa Mahal", sessionId },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.json().items[0].name, "Hawa Mahal");
  const denied = await app.inject({
    method: "POST",
    url: "/internal/providers/google/discover",
    payload: { query: "Hawa Mahal", sessionId },
  });
  assert.equal(denied.statusCode, 401);
  await app.close();
});

test("Google activation requires only the enabled flag, key, internal key and valid caps", () => {
  const names = [
    "PLACES_DATABASE_URL",
    "PLACES_API_INTERNAL_KEY",
    "GOOGLE_PLACES_NEW_ENABLED",
    "GOOGLE_PLACES_NEW_API_KEY",
    "GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP",
    "GOOGLE_PLACES_NEW_TERMS_VERIFIED",
    "GOOGLE_PLACES_NEW_RETENTION_VERIFIED",
    "GOOGLE_PLACES_NEW_DISPLAY_VERIFIED",
    "GOOGLE_PLACES_NEW_BILLING_LIMIT_CONFIGURED",
    "PLACES_SUGGEST_PROVIDER",
    "PLACES_DISCOVER_PROVIDER",
    "PLACES_NEARBY_PROVIDER",
  ] as const;
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  try {
    for (const name of names.slice(2)) delete process.env[name];
    process.env.PLACES_DATABASE_URL = "postgres://localhost/outscout_places";
    process.env.PLACES_API_INTERNAL_KEY = "gateway-key";
    process.env.GOOGLE_PLACES_NEW_ENABLED = "true";
    process.env.GOOGLE_PLACES_NEW_API_KEY = "server-key";
    assert.equal(serviceConfig().google.enabled, true);
    assert.equal(serviceConfig().routing.discover, "google");
    process.env.GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP = "100";
    assert.equal(serviceConfig().google.monthlyRequestCap, 100);
    process.env.GOOGLE_PLACES_NEW_ENABLED = "false";
    assert.equal(serviceConfig().google.enabled, false);
    assert.equal(serviceConfig().routing.discover, undefined);
    process.env.GOOGLE_PLACES_NEW_ENABLED = "true";
    delete process.env.GOOGLE_PLACES_NEW_API_KEY;
    assert.equal(serviceConfig().google.enabled, false);
    process.env.GOOGLE_PLACES_NEW_API_KEY = "server-key";
    delete process.env.PLACES_API_INTERNAL_KEY;
    assert.equal(serviceConfig().google.enabled, false);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("Google discover forwards page tokens, returns photos and normalizes address components", async () => {
  const photoName = "places/ChIJ1w5j0QWb5zsR5jgK9ZjEW7M/photos/AbC123";
  const calls: Array<{ url: URL; body: Record<string, unknown> }> = [];
  const photoCalls: Array<{ url: URL; init?: RequestInit }> = [];
  const provider = makeProvider(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/media")) {
      photoCalls.push({ url, init });
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/jpeg; charset=binary" },
      });
    }
    calls.push({
      url,
      body: init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {},
    });
    return Response.json({
      places: [
        {
          ...result,
          photos: [{ name: photoName }],
          addressComponents: [
            { longText: "Jaipur", shortText: "Jaipur", types: ["locality"] },
            {
              longText: "Rajasthan",
              shortText: "RJ",
              types: ["administrative_area_level_1"],
            },
            { longText: "India", shortText: "IN", types: ["country"] },
          ],
        },
      ],
      nextPageToken: "next-token-1",
    });
  });

  const page = await provider.discover("palaces in Jaipur", sessionId, userId, {
    pageToken: "current-token",
    maxResults: 20,
  });
  assert.equal(calls[0].body.pageToken, "current-token");
  assert.equal(page.nextPageToken, "next-token-1");
  assert.equal(page.items[0].photoName, photoName);
  assert.equal(page.items[0].locality, "Jaipur");
  assert.equal(page.items[0].region, "Rajasthan");
  assert.equal(page.items[0].country, "India");
  assert.equal(page.items[0].countryCodeIso2, "IN");

  const photo = await provider.photo(photoName, 5000);
  assert.equal(photo.contentType, "image/jpeg");
  assert.equal(photo.buffer.length, 3);
  assert.equal(photoCalls[0].url.searchParams.get("maxWidthPx"), "1600");
  assert.equal(photoCalls[0].url.searchParams.get("key"), "server-only-google-key");
});
