/**
 * Places API caching is disabled. Every read executes its loader.
 * The class remains so callers keep a single no-cache boundary.
 */
export class CatalogCache {
  constructor(_maxSize?: number) {}

  read<Result extends object>(
    _key: string,
    _ttl: number,
    load: () => Promise<Result>,
  ): Promise<Result> {
    return load();
  }

  clear(): void {}
}
