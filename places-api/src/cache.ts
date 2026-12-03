import { LRUCache } from "lru-cache";

type Load = { load: () => Promise<object> };

export class CatalogCache {
  private readonly cache: LRUCache<string, object, Load>;

  constructor(maxSize: number) {
    this.cache = new LRUCache({
      max: 4_096,
      maxSize,
      sizeCalculation: (result, key) =>
        2 * (JSON.stringify(result).length + key.length) + 256,
      fetchMethod: (_key, _stale, { context }) => context.load(),
    });
  }

  async read<Result extends object>(
    key: string,
    ttl: number,
    load: () => Promise<Result>,
  ): Promise<Result> {
    return (await this.cache.forceFetch(key, {
      ttl,
      context: { load },
    })) as Result;
  }

  clear(): void {
    this.cache.clear();
  }
}
