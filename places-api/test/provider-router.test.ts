import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  ProviderSearchResult,
} from "../src/providers/contracts";
import { ProviderUnavailableError } from "../src/providers/errors";
import { ProviderRouter } from "../src/providers/router";
import { serviceConfig } from "../src/config";
import { assertProviderCachePolicy, providerCachePolicy } from "../src/providers/cache-policy";

const sessionId = "9d6c795e-8b27-4cb7-9b73-3dfcc74d0302";
const userId = "3f0e4422-793d-4d63-9c68-3ab124ca9981";
const calls: string[] = [];

test("commercial and unknown provider cache policies fail closed", () => {
  for (const provider of ["google", "tomtom", "unregistered-provider"]) {
    const policy = providerCachePolicy(provider);
    assert.equal(policy.allowMemoryCache, false);
    assert.equal(policy.allowRedisCache, false);
    assert.equal(policy.allowPersistentStorage, false);
    assert.equal(policy.allowClientPersistence, false);
    assert.equal(policy.allowSharedCache, false);
    assert.equal(policy.allowStaleResponses, false);
    assert.equal(policy.maxTtlSeconds, 0);
    assert.doesNotThrow(() => assertProviderCachePolicy(provider));
  }
});

const place = (provider: string): NormalizedProviderPlace => ({
  reference: { provider, providerId: `${provider}-id`, providerType: "place" },
  name: provider,
  location: null,
  formattedAddress: null,
  categories: [],
  attribution: [provider],
});
const searchResult = (provider: string): ProviderSearchResult => ({
  items: [place(provider)],
  attribution: [provider],
  provider,
});

function fakeProvider(id: string): PlacesProvider {
  return {
    id,
    async suggest(_query, _session, actor) {
      calls.push(`${id}:suggest:${actor}`);
      return searchResult(id);
    },
    async discover() {
      calls.push(`${id}:discover`);
      return searchResult(id);
    },
    async nearby() {
      calls.push(`${id}:nearby`);
      return searchResult(id);
    },
    async details(type, providerId, _session, actor) {
      calls.push(`${id}:details:${type}:${providerId}:${actor}`);
      return place(id);
    },
  };
}

test("router sends each operation to its configured provider and keeps detail provenance", async () => {
  calls.length = 0;
  const router = new ProviderRouter(
    [fakeProvider("google"), fakeProvider("tomtom")],
    { suggest: "google", discover: "tomtom", nearby: "google" },
  );
  assert.equal((await router.suggest("museum", sessionId, userId)).provider, "google");
  assert.equal((await router.discover("museum", sessionId, userId)).provider, "tomtom");
  assert.equal(
    (await router.details("tomtom", "poi", "tt-123", sessionId, userId)).reference.provider,
    "tomtom",
  );
  assert.deepEqual(calls, [
    `google:suggest:${userId}`,
    "tomtom:discover",
    `tomtom:details:poi:tt-123:${userId}`,
  ]);
});

test("router fails closed when no provider is configured or the reference provider is unknown", async () => {
  const router = new ProviderRouter([fakeProvider("google")], {});
  assert.throws(() => router.providerFor("suggest"), ProviderUnavailableError);
  assert.throws(
    () => router.details("unknown", "place", "id", sessionId, userId),
    ProviderUnavailableError,
  );
});

test("configured provider-route HTTP endpoint is authenticated, no-store, and server-selected", async () => {
  calls.length = 0;
  const app = createApp(
    {} as never,
    false,
    undefined,
    { provider: fakeProvider("google"), key: "internal-test-key" },
    { discover: "google" },
  );
  await app.ready();
  const response = await app.inject({
    method: "POST",
    url: "/internal/provider-route/discover",
    headers: {
      authorization: "Bearer internal-test-key",
      "x-outscout-user": userId,
    },
    payload: { query: "Hawa Mahal", sessionId },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.json().provider, "google");
  assert.deepEqual(calls, ["google:discover"]);

  const denied = await app.inject({
    method: "POST",
    url: "/internal/provider-route/discover",
    payload: { query: "Hawa Mahal", sessionId },
  });
  assert.equal(denied.statusCode, 401);
  await app.close();
});

test("provider-route details resolve from the original provider reference", async () => {
  calls.length = 0;
  const app = createApp(
    {} as never,
    false,
    undefined,
    [
      { provider: fakeProvider("google"), key: "internal-test-key" },
      { provider: fakeProvider("tomtom"), key: "internal-test-key" },
    ],
    {},
  );
  await app.ready();
  const response = await app.inject({
    method: "POST",
    url: "/internal/provider-route/details",
    headers: {
      authorization: "Bearer internal-test-key",
      "x-outscout-user": userId,
    },
    payload: {
      reference: { provider: "tomtom", providerId: "poi-123", providerType: "poi" },
      sessionId,
    },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().reference.provider, "tomtom");
  assert.deepEqual(calls, [`tomtom:details:poi:poi-123:${userId}`]);
  await app.close();
});

test("service configuration rejects unrouted, disabled, or unsupported providers", () => {
  const names = [
    "PLACES_DATABASE_URL",
    "PLACES_API_INTERNAL_KEY",
    "GOOGLE_PLACES_NEW_ENABLED",
    "GOOGLE_PLACES_NEW_API_KEY",
    "GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP",
    "GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP",
    "GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP",
    "GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP",
    "GOOGLE_PLACES_NEW_TERMS_VERIFIED",
    "GOOGLE_PLACES_NEW_RETENTION_VERIFIED",
    "GOOGLE_PLACES_NEW_DISPLAY_VERIFIED",
    "GOOGLE_PLACES_NEW_BILLING_LIMIT_CONFIGURED",
    "TOMTOM_ENABLED",
    "TOMTOM_API_KEY",
    "TOMTOM_MONTHLY_REQUEST_CAP",
    "TOMTOM_DAILY_REQUEST_CAP",
    "TOMTOM_USER_MONTHLY_REQUEST_CAP",
    "TOMTOM_USER_DAILY_REQUEST_CAP",
    "TOMTOM_TERMS_VERIFIED",
    "TOMTOM_BILLING_LIMIT_CONFIGURED",
    "PLACES_SUGGEST_PROVIDER",
    "PLACES_DISCOVER_PROVIDER",
    "PLACES_NEARBY_PROVIDER",
  ] as const;
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  try {
    process.env.PLACES_DATABASE_URL = "postgres://localhost/outscout_places";
    process.env.PLACES_API_INTERNAL_KEY = "test-key";
    for (const name of names.filter((name) => name.startsWith("GOOGLE_PLACES_NEW_"))) {
      if (name.endsWith("_ENABLED")) process.env[name] = "true";
      else if (name.endsWith("_API_KEY")) process.env[name] = "google-key";
      else if (name.endsWith("_CAP")) process.env[name] = "10";
      else process.env[name] = "true";
    }
    process.env.PLACES_SUGGEST_PROVIDER = "google";
    process.env.PLACES_NEARBY_PROVIDER = "google";
    assert.deepEqual(serviceConfig().routing, {
      suggest: "google",
      discover: undefined,
      nearby: "google",
    });

    process.env.PLACES_SUGGEST_PROVIDER = "tomtom";
    assert.throws(() => serviceConfig(), /selected provider to be enabled/i);
    process.env.PLACES_SUGGEST_PROVIDER = "google";
    process.env.PLACES_NEARBY_PROVIDER = "tomtom";
    assert.throws(() => serviceConfig(), /must be one of: google/i);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
