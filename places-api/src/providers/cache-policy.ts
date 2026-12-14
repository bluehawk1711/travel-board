import {
  NO_PROVIDER_CACHE_POLICY,
  type ProviderCachePolicy,
} from "./contracts";

const policies: Readonly<Record<string, Readonly<ProviderCachePolicy>>> =
  Object.freeze({
    google: NO_PROVIDER_CACHE_POLICY,
    tomtom: NO_PROVIDER_CACHE_POLICY,
  });

/** Unknown providers default to no cache until an explicit policy is reviewed. */
export function providerCachePolicy(providerId: string) {
  return policies[providerId] ?? NO_PROVIDER_CACHE_POLICY;
}

/** No commercial provider cache implementation is approved in this release. */
export function assertProviderCachePolicy(providerId: string): void {
  const policy = providerCachePolicy(providerId);
  if (
    policy.allowMemoryCache ||
    policy.allowRedisCache ||
    policy.allowPersistentStorage ||
    policy.allowClientPersistence ||
    policy.allowSharedCache ||
    policy.allowStaleResponses ||
    policy.maxTtlSeconds !== 0
  ) {
    throw new Error(
      `Provider ${providerId} enables caching without an approved cache implementation.`,
    );
  }
}
