import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MESSAGES } from '../common/messages';

@Injectable()
export class CatalogClient {
  private readonly baseUrl: URL | null;
  private readonly timeoutMs: number;
  private readonly internalKey?: string;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('PLACES_API_URL');
    this.baseUrl = this.parseEndpoint(endpoint);
    this.internalKey =
      config.get<string>('PLACES_API_INTERNAL_KEY')?.trim() || undefined;
    const timeout = Number(config.get('PLACES_API_TIMEOUT_MS') ?? 1_500);
    this.timeoutMs =
      Number.isInteger(timeout) && timeout >= 100 && timeout <= 10_000
        ? timeout
        : 1_500;
  }

  private parseEndpoint(value?: string): URL | null {
    try {
      const url = new URL(value ?? '');
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        return null;
      }
      return new URL(url.origin);
    } catch {
      return null;
    }
  }

  get(path: string, query: object = {}): Promise<unknown> {
    return this.request(path, query, { method: 'GET' });
  }

  manage(
    actorId: string,
    path: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    query: object = {},
    body?: object,
  ): Promise<unknown> {
    if (!this.internalKey)
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    return this.request(`/internal/catalog/${path}`, query, {
      method,
      headers: {
        Authorization: `Bearer ${this.internalKey}`,
        'X-Catalog-Actor': actorId,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  private async request(
    path: string,
    query: object,
    init: RequestInit,
  ): Promise<unknown> {
    if (!this.baseUrl) {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    }
    const url = new URL(this.baseUrl);
    url.pathname = path;
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string' || typeof value === 'number') {
        url.searchParams.set(key, String(value));
      }
    }
    const signal = AbortSignal.timeout(this.timeoutMs);
    const attempts = init.method === 'GET' ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, { ...init, signal, redirect: 'error' });
      } catch {
        if (signal.aborted) break;
        continue;
      }
      if (response.ok) {
        try {
          return (await response.json()) as unknown;
        } catch {
          break;
        }
      }
      await response.body?.cancel().catch(() => {});
      if (response.status === 404) {
        throw new NotFoundException(MESSAGES.PLACES.CATALOG_NOT_FOUND);
      }
      if (response.status === 400) {
        throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
      }
      if (response.status === 409) {
        throw new ConflictException(MESSAGES.PLACES.CATALOG_CONFLICT);
      }
      if (response.status < 500 || signal.aborted) break;
    }
    throw new ServiceUnavailableException(MESSAGES.PLACES.CATALOG_UNAVAILABLE);
  }
}
