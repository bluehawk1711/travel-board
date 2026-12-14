import { NotFoundException, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  BoardNotificationSettingsController,
  BoardNotificationSettingsService,
} from '../src/boards/board-notification-settings';
import {
  createHttpTestApp,
  TEST_JWT_SECRET,
  TEST_USER,
} from './helpers/http-app';

const boardId = '22222222-2222-4222-8222-222222222222';
const path = `/boards/${boardId}/notification-settings`;

describe('Board notification preferences HTTP', () => {
  let app: INestApplication<App>;
  let token: string;
  const settings = { get: jest.fn(), update: jest.fn() };

  beforeAll(async () => {
    app = (await createHttpTestApp({
      controllers: [BoardNotificationSettingsController],
      providers: [
        { provide: BoardNotificationSettingsService, useValue: settings },
      ],
    })) as INestApplication<App>;
    token = new JwtService({ secret: TEST_JWT_SECRET }).sign({
      sub: TEST_USER.id,
    });
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('requires authentication for reads and writes', async () => {
    await request(app.getHttpServer()).get(path).expect(401);
    await request(app.getHttpServer())
      .patch(path)
      .send({ muted: true })
      .expect(401);
    expect(settings.get).not.toHaveBeenCalled();
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('requires a boolean and a valid board identifier', async () => {
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .send({ muted: 'true' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .send({})
      .expect(400);
    await request(app.getHttpServer())
      .get('/boards/invalid/notification-settings')
      .auth(token, { type: 'bearer' })
      .expect(400);
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('binds preference writes to the authenticated member', async () => {
    settings.update.mockResolvedValueOnce({ muted: true });
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .send({ muted: true, userId: 'another-member' })
      .expect(200, { muted: true });
    expect(settings.update).toHaveBeenCalledWith(boardId, TEST_USER, true);
  });

  it('returns the service membership denial without exposing a setting', async () => {
    settings.get.mockRejectedValueOnce(new NotFoundException());
    await request(app.getHttpServer())
      .get(path)
      .auth(token, { type: 'bearer' })
      .expect(404);
  });
});
