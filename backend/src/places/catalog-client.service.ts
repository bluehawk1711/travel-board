import {
  BadRequestException,
  ConflictException,
  HttpException,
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
  private readonly providerTimeoutMs: number;
  private readonly internalKey?: string;
  private readonly allowLocalPhotos: boolean;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('PLACES_API_URL');
    this.baseUrl = this.parseEndpoint(endpoint);
    this.allowLocalPhotos =
      config.get('NODE_ENV') !== 'production' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(
        this.baseUrl?.hostname ?? '',
      );
    this.internalKey =
      config.get<string>('PLACES_API_INTERNAL_KEY')?.trim() || undefined;
    const timeout = Number(config.get('PLACES_API_TIMEOUT_MS') ?? 1_500);
    this.timeoutMs =
      Number.isInteger(timeout) && timeout >= 100 && timeout <= 30_000
        ? timeout
        : 1_500;
    const providerTimeout = Number(
      config.get('PLACES_PROVIDER_TIMEOUT_MS') ?? 10_000,
    );
    this.providerTimeoutMs =
      Number.isInteger(providerTimeout) &&
      providerTimeout >= 500 &&
      providerTimeout <= 30_000
        ? providerTimeout
        : 10_000;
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

  async localPhoto(file: string): Promise<Buffer> {
    if (
      !this.allowLocalPhotos ||
      !this.baseUrl ||
      !/^Q\d{1,20}\.webp$/.test(file)
    ) {
      throw new NotFoundException(MESSAGES.PLACES.CATALOG_NOT_FOUND);
    }
    const url = new URL(`/dev-photos/${file}`, this.baseUrl);
    try {
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (
        response.ok &&
        response.headers.get('content-type') === 'image/webp'
      ) {
        return Buffer.from(await response.arrayBuffer());
      }
      await response.body?.cancel().catch(() => undefined);
    } catch {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    }
    throw new NotFoundException(MESSAGES.PLACES.CATALOG_NOT_FOUND);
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

  async providerPost(
    provider: 'google',
    path: string,
    userId: string,
    body: object,
  ): Promise<unknown> {
    if (!this.internalKey) {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    }
    try {
      return await this.request(
        `/internal/providers/${provider}/${path}`,
        {},
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.internalKey}`,
            'X-Outscout-User': userId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
        this.providerTimeoutMs,
      );
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ServiceUnavailableException
      ) {
        throw new ServiceUnavailableException(
          MESSAGES.PLACES.PROVIDER_UNAVAILABLE,
        );
      }
      throw error;
    }
  }

  async providerRoutePost(
    path: 'suggest' | 'discover' | 'nearby' | 'details',
    userId: string,
    body: object,
  ): Promise<unknown> {
    if (!this.internalKey) {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    }
    try {
      return await this.request(
        `/internal/provider-route/${path}`,
        {},
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.internalKey}`,
            'X-Outscout-User': userId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
        this.providerTimeoutMs,
      );
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ServiceUnavailableException
      ) {
        throw new ServiceUnavailableException(
          MESSAGES.PLACES.PROVIDER_UNAVAILABLE,
        );
      }
      throw error;
    }
  }

  async providerPhoto(
    name: string,
    width: number,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    if (!this.internalKey || !this.baseUrl) {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.CATALOG_UNAVAILABLE,
      );
    }
    const url = new URL(this.baseUrl);
    url.pathname = '/internal/provider-route/photo';
    url.searchParams.set('name', name);
    url.searchParams.set('w', String(width));
    const serviceActor = '00000000-0000-4000-8000-000000000000';
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${this.internalKey}`,
          'X-Outscout-User': serviceActor,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(this.providerTimeoutMs),
      });
      if (response.ok) {
        const contentType =
          response.headers.get('content-type')?.split(';')[0]?.trim() ||
          'image/jpeg';
        if (!/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
          await response.body?.cancel().catch(() => {});
          throw new ServiceUnavailableException(
            MESSAGES.PLACES.PROVIDER_UNAVAILABLE,
          );
        }
        return {
          buffer: Buffer.from(await response.arrayBuffer()),
          contentType,
        };
      }
      await response.body?.cancel().catch(() => {});
      if (response.status === 429) {
        throw new HttpException(MESSAGES.PLACES.PROVIDER_LIMIT, 429);
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
    }
    throw new ServiceUnavailableException(MESSAGES.PLACES.PROVIDER_UNAVAILABLE);
  }

  private async request(
    path: string,
    query: object,
    init: RequestInit,
    timeoutMs = this.timeoutMs,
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
    const signal = AbortSignal.timeout(timeoutMs);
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
      if (response.status === 429) {
        throw new HttpException(MESSAGES.PLACES.PROVIDER_LIMIT, 429);
      }
      if (response.status < 500 || signal.aborted) break;
    }
    throw new ServiceUnavailableException(MESSAGES.PLACES.CATALOG_UNAVAILABLE);
  }
}
