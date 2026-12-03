import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PG_CONNECTION } from '../src/db/dbProvider';
import {
  AdminBoardCategoriesController,
  BoardCategoriesController,
} from '../src/taxonomy/board-taxonomy.controller';
import { BoardTaxonomyService } from '../src/taxonomy/board-taxonomy.service';
import {
  createHttpTestApp,
  TEST_JWT_SECRET,
  TEST_USER,
} from './helpers/http-app';

const CATEGORY = {
  id: '44444444-4444-4444-8444-444444444444',
  slug: 'beach',
  name: 'Beach',
  description: null,
  icon: null,
  color: null,
  displayOrder: 10,
  active: true,
};

const mockTaxonomy = {
  listPublic: jest.fn().mockResolvedValue([CATEGORY]),
  listAll: jest.fn().mockResolvedValue([CATEGORY]),
  create: jest.fn().mockResolvedValue(CATEGORY),
  update: jest.fn().mockResolvedValue(CATEGORY),
  remove: jest.fn().mockResolvedValue({ deleted: true }),
};

async function app(guardAllows: boolean) {
  return (await createHttpTestApp({
    controllers: [BoardCategoriesController, AdminBoardCategoriesController],
    providers: [
      { provide: BoardTaxonomyService, useValue: mockTaxonomy },
      // The real AdminGuard is instantiated for @UseGuards(AdminGuard), so
      // give it a config and a database stub instead of mocking the class.
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) =>
            key === 'ADMIN_USER_IDS'
              ? guardAllows
                ? TEST_USER.id
                : ''
              : undefined,
        },
      },
      {
        provide: PG_CONNECTION,
        useValue: {
          query: {
            users: {
              findFirst: jest
                .fn()
                .mockResolvedValue({ adminStaff: false, suspendedAt: null }),
            },
          },
        },
      },
    ],
  })) as INestApplication<App>;
}

describe('Board taxonomy HTTP surface', () => {
  describe('public read and staff writes', () => {
    let server: INestApplication<App>;
    let token: string;

    beforeAll(async () => {
      server = await app(true);
      token = new JwtService({ secret: TEST_JWT_SECRET }).sign({
        sub: TEST_USER.id,
        email: TEST_USER.email,
      });
    });

    afterAll(async () => {
      await server.close();
    });

    beforeEach(() => jest.clearAllMocks());

    it('lists active terms anonymously', async () => {
      await request(server.getHttpServer())
        .get('/board-categories')
        .expect(200)
        .expect([CATEGORY]);
    });

    it('rejects anonymous taxonomy writes', async () => {
      await request(server.getHttpServer())
        .post('/admin/board-categories')
        .send({ name: 'Beach', slug: 'beach' })
        .expect(401);
    });

    it('validates slug format before reaching the service', async () => {
      await request(server.getHttpServer())
        .post('/admin/board-categories')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beach', slug: 'Not A Slug' })
        .expect(400);
      expect(mockTaxonomy.create).not.toHaveBeenCalled();
    });

    it('creates a term for staff', async () => {
      await request(server.getHttpServer())
        .post('/admin/board-categories')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beach', slug: 'beach', displayOrder: 10 })
        .expect(201);
      expect(mockTaxonomy.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Beach',
          slug: 'beach',
          displayOrder: 10,
        }),
        TEST_USER.id,
      );
    });
  });

  describe('staff denial', () => {
    let server: INestApplication<App>;

    beforeAll(async () => {
      server = await app(false);
    });

    afterAll(async () => {
      await server.close();
    });

    it('denies non-staff taxonomy access', async () => {
      const token = new JwtService({ secret: TEST_JWT_SECRET }).sign({
        sub: TEST_USER.id,
        email: TEST_USER.email,
      });
      await request(server.getHttpServer())
        .get('/admin/board-categories')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      expect(mockTaxonomy.listAll).not.toHaveBeenCalled();
    });
  });
});
