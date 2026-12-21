import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ProviderQuotaExceededError,
  ProviderUnavailableError,
  TomTomPlacesProvider,
} from "../src/providers/tomtom";
import { createApp } from "../src/app";
import { serviceConfig } from "../src/config";

const sessionId = "9d6c795e-8b27-4cb7-9b73-3dfcc74d0302";
const userId = "3f0e4422-793d-4d63-9c68-3ab124ca9981";
const sample = {
  results: [
    {
      id: "provider-place_1",
      type: "poi",
      title: "India Gate",
      subtitles: ["New Delhi", "India"],
      poiTypes: [{ name: "Memorial" }],
      address: {
        municipality: "New Delhi",
        countrySubdivision: "Delhi",
        country: "India",
        countryCodeIso2: "IN",
      },
    },
    { type: "poi", title: "Missing stable reference" },
    { id: "action", type: "discoverAction", title: "Monuments" },
  ],
};

test("TomTom suggest uses the v3 session flow and normalizes result provenance", async () => {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let reservation: { userId: string; operation: string } | undefined;
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async (reservedUserId, operation) => {
      reservation = { userId: reservedUserId, operation };
      return true;
    },
    fetcher: async (input, init) => {
      calls.push({ url: new URL(String(input)), init: init ?? {} });
      return Response.json(sample);
    },
  });

  const result = await provider.suggest("India Gate", sessionId, userId, {
    latitude: 28.6129,
    longitude: 77.2295,
    radiusMeters: 5_000,
    countryCodeIso2: "IN",
    language: "en-IN",
    maxResults: 8,
  });
  const headers = new Headers(calls[0].init.headers);
  assert.equal(
    calls[0].url.href,
    "https://api.tomtom.com/maps/orbis/places/suggest",
  );
  assert.equal(calls[0].init.method, "POST");
  assert.equal(headers.get("TomTom-Api-Version"), "3");
  assert.equal(
    headers.get("Attributes"),
    "results(id,type,title,subtitles,poiTypes,address)",
  );
  assert.equal(headers.get("TomTom-Api-Key"), "server-only-key");
  assert.match(headers.get("Session-Id") ?? "", /^[0-9a-f-]{36}$/i);
  assert.equal(headers.get("Accept-Language"), "en-IN");
  assert.notEqual(headers.get("Session-Id"), sessionId);
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    query: "India Gate",
    origin: { type: "point", coordinates: [77.2295, 28.6129] },
    preferences: {
      geometry: { type: "point", coordinates: [77.2295, 28.6129] },
    },
    filters: {
      countryCodesIso2: ["IN"],
      geometry: {
        type: "circle",
        center: [77.2295, 28.6129],
        radiusInMeters: 5_000,
      },
    },
    maxResults: 8,
  });
  assert.deepEqual(result.items[0], {
    reference: {
      provider: "tomtom",
      providerId: "provider-place_1",
      providerType: "poi",
    },
    name: "India Gate",
    location: null,
    formattedAddress: "New Delhi, India",
    locality: "New Delhi",
    region: "Delhi",
    country: "India",
    countryCodeIso2: "IN",
    categories: ["Memorial"],
    attribution: ["TomTom"],
  });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.attribution, ["TomTom"]);
  assert.deepEqual(reservation, { userId, operation: "suggest" });
});

test("TomTom search sessions are scoped to the signed-in user", async () => {
  const sessionHeaders: string[] = [];
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async () => true,
    fetcher: async (_input, init) => {
      sessionHeaders.push(new Headers(init?.headers).get("Session-Id") ?? "");
      return Response.json({ results: [] });
    },
  });

  await provider.suggest("cafe", sessionId, userId);
  await provider.suggest(
    "cafe",
    sessionId,
    "7f14e56f-5353-4f71-98dc-cde1c201b2cf",
  );
  assert.notEqual(sessionHeaders[0], sessionHeaders[1]);
});

test("details accepts the provider result type and uses TomTom's details path type", async () => {
  let requestUrl = "";
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async () => true,
    fetcher: async (input) => {
      requestUrl = String(input);
      return Response.json({
        id: "poi_123",
        type: "poi",
        title: "India Gate",
        position: { type: "Point", coordinates: [77.2295, 28.6129] },
      });
    },
  });

  const result = await provider.details("poi", "poi_123", sessionId, userId);
  assert.equal(
    requestUrl,
    "https://api.tomtom.com/maps/orbis/places/details/pois/poi_123",
  );
  assert.equal(result.reference.providerType, "poi");
  assert.deepEqual(result.attribution, ["TomTom"]);
});

test("details rejects malformed provider records without returning an empty place", async () => {
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async () => true,
    fetcher: async () =>
      Response.json({ title: "Missing provider identity", type: "poi" }),
  });

  await assert.rejects(
    provider.details("poi", "poi_123", sessionId, userId),
    ProviderUnavailableError,
  );
});

test("TomTom quota exhaustion fails closed before making a provider call", async () => {
  let fetchCount = 0;
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async () => false,
    fetcher: async () => {
      fetchCount += 1;
      return Response.json(sample);
    },
  });

  await assert.rejects(
    provider.suggest("cafe", sessionId, userId),
    ProviderQuotaExceededError,
  );
  assert.equal(fetchCount, 0);
});

test("TomTom activates with enablement and API key and uses default request caps", () => {
  const names = [
    "PLACES_DATABASE_URL",
    "PLACES_API_INTERNAL_KEY",
    "PLACES_SUGGEST_PROVIDER",
    "PLACES_DISCOVER_PROVIDER",
    "PLACES_DISCOVERY_PROVIDER",
    "TOMTOM_ENABLED",
    "TOMTOM_API_KEY",
    "TOMTOM_MONTHLY_REQUEST_CAP",
    "TOMTOM_DAILY_REQUEST_CAP",
    "TOMTOM_USER_MONTHLY_REQUEST_CAP",
    "TOMTOM_USER_DAILY_REQUEST_CAP",
  ] as const;
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  try {
    process.env.PLACES_DATABASE_URL = "postgres://localhost/outscout_places";
    process.env.PLACES_API_INTERNAL_KEY = "gateway-key";
    process.env.PLACES_SUGGEST_PROVIDER = "tomtom";
    process.env.PLACES_DISCOVER_PROVIDER = "tomtom";
    delete process.env.PLACES_DISCOVERY_PROVIDER;
    process.env.TOMTOM_ENABLED = "true";
    process.env.TOMTOM_API_KEY = "server-only-key";
    for (const name of names.slice(7)) delete process.env[name];
    const enabled = serviceConfig().tomtom;
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.apiKey, "server-only-key");
    assert.deepEqual(serviceConfig().routing, {
      suggest: "tomtom",
      discover: "tomtom",
      nearby: undefined,
    });
    assert.deepEqual(
      {
        monthly: enabled.monthlyRequestCap,
        daily: enabled.dailyRequestCap,
        userMonthly: enabled.userMonthlyRequestCap,
        userDaily: enabled.userDailyRequestCap,
      },
      { monthly: 15_000, daily: 500, userMonthly: 3_000, userDaily: 100 },
    );

    delete process.env.PLACES_DISCOVER_PROVIDER;
    process.env.PLACES_DISCOVERY_PROVIDER = "tomtom";
    assert.equal(serviceConfig().routing.discover, "tomtom");
    process.env.PLACES_DISCOVER_PROVIDER = "google";
    assert.throws(() => serviceConfig(), /conflicts with/i);
    delete process.env.PLACES_DISCOVERY_PROVIDER;
    delete process.env.PLACES_SUGGEST_PROVIDER;
    delete process.env.PLACES_DISCOVER_PROVIDER;
    process.env.TOMTOM_ENABLED = "false";
    assert.equal(serviceConfig().tomtom.enabled, false);
    process.env.TOMTOM_ENABLED = "true";
    delete process.env.TOMTOM_API_KEY;
    assert.equal(serviceConfig().tomtom.enabled, false);
  } finally {
    for (const name of names) {
      const value = previous.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("Postgres quota accounting failures fail closed as provider unavailable", async () => {
  let fetchCount = 0;
  const provider = new TomTomPlacesProvider({
    apiKey: "server-only-key",
    reserveRequest: async () => {
      throw new Error("database offline");
    },
    fetcher: async () => {
      fetchCount += 1;
      return Response.json(sample);
    },
  });

  await assert.rejects(
    provider.suggest("cafe", sessionId, userId),
    /provider is unavailable/i,
  );
  assert.equal(fetchCount, 0);
});

test("provider gateway requires internal auth and forwards the authenticated user scope", async () => {
  let seenUser = "";
  let seenDetailsType = "";
  const provider = {
    id: "tomtom",
    suggest: async (_query: string, _session: string, user: string) => {
      seenUser = user;
      return { provider: "tomtom", attribution: ["TomTom"], items: [] };
    },
    discover: async () => ({
      provider: "tomtom",
      attribution: ["TomTom"],
      items: [],
    }),
    details: async (type: string) => {
      seenDetailsType = type;
      return {
        reference: { provider: "tomtom", providerId: "x", providerType: "poi" },
        name: "",
        location: null,
        formattedAddress: null,
        categories: [],
        attribution: ["TomTom"],
      };
    },
  };
  const app = createApp({} as never, false, undefined, {
    provider,
    key: "gateway-key",
  });
  await app.ready();
  try {
    const unauthorized = await app.inject({
      method: "POST",
      url: "/internal/providers/tomtom/suggest",
      payload: { query: "cafe", sessionId },
    });
    assert.equal(unauthorized.statusCode, 401);

    const response = await app.inject({
      method: "POST",
      url: "/internal/providers/tomtom/suggest",
      headers: {
        authorization: "Bearer gateway-key",
        "x-outscout-user": userId,
      },
      payload: { query: "cafe", sessionId },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(seenUser, userId);
    assert.equal(response.headers["cache-control"], "no-store");

    const details = await app.inject({
      method: "POST",
      url: "/internal/providers/tomtom/details",
      headers: {
        authorization: "Bearer gateway-key",
        "x-outscout-user": userId,
      },
      payload: { type: "poi", id: "provider-place_1", sessionId },
    });
    assert.equal(details.statusCode, 200);
    assert.equal(seenDetailsType, "poi");
  } finally {
    await app.close();
  }
});
