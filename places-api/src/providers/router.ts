import type {
  NormalizedProviderPlace,
  PlacesProvider,
  PlacesSearchOptions,
  ProviderPhoto,
  ProviderSearchResult,
} from "./contracts";
import { ProviderUnavailableError } from "./errors";
import { assertProviderCachePolicy } from "./cache-policy";

export type ProviderSearchOperation = "suggest" | "discover" | "nearby";

export type ProviderRoutingConfig = Partial<
  Record<ProviderSearchOperation, string>
>;

/** Resolves trusted server configuration to an enabled provider. */
export class ProviderRouter {
  private readonly providers: ReadonlyMap<string, PlacesProvider>;

  constructor(
    providers: readonly PlacesProvider[],
    private readonly routing: ProviderRoutingConfig,
  ) {
    const registry = new Map<string, PlacesProvider>();
    for (const provider of providers) {
      if (!/^[a-z][a-z0-9-]{0,30}$/.test(provider.id)) {
        throw new Error("A places provider must use a safe registry identifier.");
      }
      if (registry.has(provider.id)) {
        throw new Error(`Duplicate places provider registration: ${provider.id}`);
      }
      assertProviderCachePolicy(provider.id);
      registry.set(provider.id, provider);
    }
    this.providers = registry;
  }

  providerFor(operation: ProviderSearchOperation): PlacesProvider {
    const providerId = this.routing[operation];
    const provider = providerId ? this.providers.get(providerId) : undefined;
    if (!provider) throw new ProviderUnavailableError();
    if (operation === "nearby" && !provider.nearby) {
      throw new ProviderUnavailableError();
    }
    return provider;
  }

  suggest(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    return this.providerFor("suggest").suggest(
      query,
      sessionId,
      userId,
      options,
    );
  }

  discover(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    return this.providerFor("discover").discover(
      query,
      sessionId,
      userId,
      options,
    );
  }

  nearby(
    includedTypes: string[],
    sessionId: string,
    userId: string,
    options: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    const provider = this.providerFor("nearby");
    if (!provider.nearby) throw new ProviderUnavailableError();
    return provider.nearby(includedTypes, sessionId, userId, options);
  }

  photo(photoName: string, maxWidth: number): Promise<ProviderPhoto> {
    const provider = [...this.providers.values()].find((entry) => entry.photo);
    if (!provider?.photo) throw new ProviderUnavailableError();
    return provider.photo(photoName, maxWidth);
  }

  details(
    providerId: string,
    type: string,
    id: string,
    sessionId: string,
    userId: string,
  ): Promise<NormalizedProviderPlace> {
    const provider = this.providers.get(providerId);
    if (!provider) throw new ProviderUnavailableError();
    return provider.details(type, id, sessionId, userId);
  }
}
