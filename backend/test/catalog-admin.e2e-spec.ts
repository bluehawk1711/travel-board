import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { CatalogManagementController } from '../src/admin/catalog-management.controller';
import { AdminGuard } from '../src/admin/admin.guard';
import { CatalogClient } from '../src/places/catalog-client.service';
import { TEST_USER } from './helpers/http-app';

describe('Catalog administration proxy (HTTP)', () => {
  let app: INestApplication;
  let server: Server;
  const manage = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CatalogManagementController],
      providers: [
        { provide: CatalogClient, useValue: { manage } },
        {
          provide: APP_GUARD,
          useValue: {
            canActivate: (context: {
              switchToHttp: () => { getRequest: () => { user?: unknown } };
            }) => {
              context.switchToHttp().getRequest().user = TEST_USER;
              return true;
            },
          },
        },
      ],
    })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    server = app.getHttpServer() as Server;
  });

  beforeEach(() => {
    manage.mockReset().mockResolvedValue({ ok: true });
  });

  afterAll(async () => {
    await app.close();
  });

  it('forwards the import-readiness request with the staff actor', async () => {
    await request(server)
      .get('/admin/places-catalog/import-report')
      .expect(200, { ok: true });
    expect(manage).toHaveBeenCalledWith(TEST_USER.id, 'import-report', 'GET');
  });

  it('forwards photo attach and detach with validated UUIDs', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const photoId = '22222222-2222-4222-8222-222222222222';
    const record = {
      publicUrl: 'https://example.com/photo.webp',
      creator: 'Photographer',
    };
    await request(server)
      .post(`/admin/places-catalog/places/${id}/photos`)
      .send({ record })
      .expect(201, { ok: true });
    expect(manage).toHaveBeenLastCalledWith(
      TEST_USER.id,
      `places/${id}/photos`,
      'POST',
      {},
      record,
    );
    await request(server)
      .delete(`/admin/places-catalog/places/${id}/photos/${photoId}`)
      .expect(200, { ok: true });
    expect(manage).toHaveBeenLastCalledWith(
      TEST_USER.id,
      `places/${id}/photos/${photoId}`,
      'DELETE',
    );
  });

  it('rejects malformed identifiers before calling the Places API', async () => {
    await request(server)
      .post('/admin/places-catalog/places/not-a-uuid/photos')
      .send({ record: {} })
      .expect(400);
    await request(server)
      .delete(
        '/admin/places-catalog/places/11111111-1111-4111-8111-111111111111/photos/not-a-uuid',
      )
      .expect(400);
    await request(server)
      .post(
        '/admin/places-catalog/places/11111111-1111-4111-8111-111111111111/photos',
      )
      .send({ record: 'not-an-object' })
      .expect(400);
    expect(manage).not.toHaveBeenCalled();
  });
});
