import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { CatalogClient } from '../src/places/catalog-client.service';
import { CatalogController } from '../src/places/catalog.controller';
import { createHttpTestApp } from './helpers/http-app';

describe('Places catalog proxy (HTTP)', () => {
  let app: INestApplication;
  let server: Server;
  const upstream = jest.spyOn(globalThis, 'fetch');

  beforeAll(async () => {
    app = await createHttpTestApp({
      controllers: [CatalogController],
      providers: [
        CatalogClient,
        {
          provide: ConfigService,
          useValue: new ConfigService({
            PLACES_API_URL: 'http://127.0.0.1:4001',
            PLACES_API_TIMEOUT_MS: 500,
          }),
        },
      ],
    });
    server = app.getHttpServer() as Server;
  });

  afterEach(() => upstream.mockReset());

  afterAll(async () => {
    upstream.mockRestore();
    await app.close();
  });

  it('forwards validated search filters to the configured service', async () => {
    upstream.mockResolvedValueOnce(
      Response.json({ items: [], nextOffset: null }),
    );
    await request(server)
      .get('/places/catalog/search?q=Hawa%20Mahal&city=jaipur&limit=8')
      .expect(200, { items: [], nextOffset: null });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, options] = upstream.mock.calls[0];
    if (!(url instanceof URL)) throw new Error('Expected request URL');
    const forwarded = url;
    expect(forwarded.origin + forwarded.pathname).toBe(
      'http://127.0.0.1:4001/places/search',
    );
    expect(Object.fromEntries(forwarded.searchParams)).toEqual({
      q: 'Hawa Mahal',
      city: 'jaipur',
      limit: '8',
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.redirect).toBe('error');
  });

  it('rejects invalid filters and routes without calling the catalog', async () => {
    await request(server).get('/places/catalog?limit=101').expect(400);
    await request(server).get('/places/catalog/places/invalid').expect(400);
    await request(server).get('/places/catalog/internal').expect(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('retries transient failures and maps a persistent outage to 503', async () => {
    upstream.mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    );
    await request(server).get('/places/catalog/featured').expect(503);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('maps a hidden or missing place to 404 without retrying', async () => {
    upstream.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await request(server)
      .get('/places/catalog/places/11111111-1111-4111-8111-111111111111/photos')
      .expect(404);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
