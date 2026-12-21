import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogClient } from './catalog-client.service';

describe('CatalogClient — commercial provider proxy', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('maps a disabled or missing internal provider route to 503', async () => {
    const values: Record<string, string> = {
      PLACES_API_URL: 'http://localhost:4001',
      PLACES_API_INTERNAL_KEY: 'internal-test-key',
      PLACES_API_TIMEOUT_MS: '500',
      NODE_ENV: 'test',
    };
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const client = new CatalogClient(config);
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));

    await expect(
      client.providerPost('tomtom', 'suggest', 'user-123', {
        query: 'cafe',
        sessionId: 'session-id',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('maps an unavailable Places provider route to a provider-unavailable response', async () => {
    const values: Record<string, string> = {
      PLACES_API_URL: 'http://localhost:4001',
      PLACES_API_INTERNAL_KEY: 'internal-test-key',
      PLACES_API_TIMEOUT_MS: '500',
      NODE_ENV: 'test',
    };
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const client = new CatalogClient(config);
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(null, { status: 503 }));

    const request = client.providerRoutePost('discover', 'user-123', {
      query: 'cafe',
      sessionId: 'session-id',
    });
    await expect(request).rejects.toMatchObject({
      status: 503,
      response: {
        message: expect.stringMatching(/provider is temporarily unavailable/i),
      },
    });
  });

  it('proxies Google provider calls only through the configured Places API', async () => {
    const values: Record<string, string> = {
      PLACES_API_URL: 'http://localhost:4001',
      PLACES_API_INTERNAL_KEY: 'internal-test-key',
      PLACES_API_TIMEOUT_MS: '500',
      NODE_ENV: 'test',
    };
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const client = new CatalogClient(config);
    let requestUrl = '';
    let requestHeaders: Headers | undefined;
    global.fetch = jest.fn((input, init) => {
      requestUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      requestHeaders = new Headers(init?.headers);
      return Promise.resolve(Response.json({ provider: 'google', items: [] }));
    });

    await expect(
      client.providerPost('google', 'nearby', 'user-123', {
        sessionId: 'session-id',
        latitude: 26.9,
        longitude: 75.8,
        radiusMeters: 5000,
        includedTypes: ['tourist_attraction'],
      }),
    ).resolves.toEqual({ provider: 'google', items: [] });
    expect(requestUrl).toBe(
      'http://localhost:4001/internal/providers/google/nearby',
    );
    expect(requestHeaders?.get('authorization')).toBe(
      'Bearer internal-test-key',
    );
    expect(requestHeaders?.get('x-outscout-user')).toBe('user-123');
  });

  it('proxies provider-routed calls without accepting a client provider selector', async () => {
    const values: Record<string, string> = {
      PLACES_API_URL: 'http://localhost:4001',
      PLACES_API_INTERNAL_KEY: 'internal-test-key',
      PLACES_API_TIMEOUT_MS: '500',
      NODE_ENV: 'test',
    };
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const client = new CatalogClient(config);
    let requestUrl = '';
    let requestBody = '';
    global.fetch = jest.fn((input, init) => {
      requestUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      requestBody = typeof init?.body === 'string' ? init.body : '';
      return Promise.resolve(Response.json({ provider: 'tomtom', items: [] }));
    });

    await expect(
      client.providerRoutePost('discover', 'user-123', {
        query: 'cafe',
        sessionId: 'session-id',
      }),
    ).resolves.toEqual({ provider: 'tomtom', items: [] });
    expect(requestUrl).toBe(
      'http://localhost:4001/internal/provider-route/discover',
    );
    expect(JSON.parse(requestBody)).toEqual({
      query: 'cafe',
      sessionId: 'session-id',
    });
    expect(requestBody).not.toContain('provider');
  });
});
