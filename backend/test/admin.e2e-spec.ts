import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AdminController } from '../src/admin/admin.controller';
import { AdminControlsController } from '../src/admin/admin-controls.controller';
import { AdminControlsService } from '../src/admin/admin-controls.service';
import type { AdminQueryDto } from '../src/admin/admin-query.dto';
import { AdminService } from '../src/admin/admin.service';
import { BoardReportsController } from '../src/admin/board-reports.controller';
import { BoardReportsService } from '../src/admin/board-reports.service';
import { BoardsGateway } from '../src/boards/boards.gateway';
import { PG_CONNECTION } from '../src/db/dbProvider';
import {
  createHttpTestApp,
  TEST_JWT_SECRET,
  TEST_USER,
} from './helpers/http-app';

describe('Admin HTTP surface', () => {
  let app: INestApplication<App>;
  const jwt = new JwtService({ secret: TEST_JWT_SECRET });
  const totals = { accounts: 2, trips: 4, publicTrips: 3, stops: 19 };
  const gateway = {
    restrictBoardRoom: jest.fn(),
    broadcastBoardChange: jest.fn(),
  };
  const service = {
    overview: jest.fn(() => totals),
    analytics: jest.fn<unknown[], [number]>(() => []),
    updateBoard: jest.fn(() => ({ id: TEST_USER.id })),
    revokeAccountSessions: jest.fn(() => ({ revoked: 1 })),
    removePublicComment: jest.fn(() => ({ id: TEST_USER.id })),
    catalog: jest.fn<
      { catalog: string; rows: unknown[]; hasNext: boolean },
      [AdminQueryDto]
    >(() => ({
      catalog: 'accounts',
      rows: [],
      hasNext: false,
    })),
  };
  const reports = {
    list: jest.fn(() => ({ rows: [], hasNext: false })),
    submit: jest.fn(() => ({ message: 'Report sent for review' })),
    review: jest.fn(() => ({ id: TEST_USER.id, status: 'RESOLVED' })),
  };
  const controls = {
    setStaff: jest.fn(() => ({})),
    setAccountState: jest.fn(() => ({})),
    deleteAccount: jest.fn(() => ({})),
    updateCollaborator: jest.fn(() => ({})),
  };
  const delegatedId = '22222222-2222-4222-8222-222222222222';
  const lookupStaff = jest.fn();

  beforeAll(async () => {
    app = (await createHttpTestApp({
      controllers: [
        AdminController,
        BoardReportsController,
        AdminControlsController,
      ],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: BoardReportsService, useValue: reports },
        { provide: BoardsGateway, useValue: gateway },
        {
          provide: PG_CONNECTION,
          useValue: { query: { users: { findFirst: lookupStaff } } },
        },
        { provide: AdminControlsService, useValue: controls },
        {
          provide: ConfigService,
          useValue: new ConfigService({ ADMIN_USER_IDS: TEST_USER.id }),
        },
      ],
    })) as INestApplication<App>;
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces admin access and validates destructive lifecycle and collaborator requests', async () => {
    const auth = `Bearer ${jwt.sign({ sub: TEST_USER.id })}`;
    const other = `Bearer ${jwt.sign({ sub: delegatedId })}`;
    const account = `/admin/accounts/${delegatedId}`;
    const member = `/admin/boards/${TEST_USER.id}/collaborators/${delegatedId}`;
    await request(app.getHttpServer())
      .patch(`${account}/state`)
      .set('Authorization', other)
      .send({ state: 'SUSPENDED' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`${account}/delete`)
      .set('Authorization', auth)
      .send({ confirmId: 'incorrect' })
      .expect(400);
    expect(controls.deleteAccount).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .patch(member)
      .set('Authorization', auth)
      .send({ role: 'OWNER' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(member)
      .set('Authorization', auth)
      .send({ role: 'EDITOR' })
      .expect(200);
    expect(controls.updateCollaborator).toHaveBeenCalledWith(
      TEST_USER.id,
      TEST_USER.id,
      delegatedId,
      'EDITOR',
    );

    lookupStaff.mockResolvedValueOnce({ adminStaff: true, suspendedAt: null });
    await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', other)
      .expect(200);
    lookupStaff.mockResolvedValueOnce({
      adminStaff: true,
      suspendedAt: new Date(),
    });
    await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', other)
      .expect(403);
  });

  beforeEach(() => jest.clearAllMocks());

  it.each(['/admin/overview', '/admin/catalog', '/admin/reports'])(
    'rejects anonymous and standard accounts on %s',
    async (path) => {
      await request(app.getHttpServer()).get(path).expect(401);
      const token = jwt.sign({ sub: '22222222-2222-4222-8222-222222222222' });
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      expect(service.overview).not.toHaveBeenCalled();
      expect(service.catalog).not.toHaveBeenCalled();
      expect(reports.list).not.toHaveBeenCalled();
    },
  );

  it('separates report submission from allowlisted review and records the authenticated reviewer', async () => {
    const regularId = '22222222-2222-4222-8222-222222222222';
    const regularToken = jwt.sign({ sub: regularId });
    const adminToken = jwt.sign({ sub: TEST_USER.id });
    const vote = { status: 'RESOLVED', note: '  Reviewed evidence  ' };

    await request(app.getHttpServer())
      .post('/board-reports')
      .set('Authorization', `Bearer ${regularToken}`)
      .send({ boardId: TEST_USER.id, reason: 'PRIVACY', details: '' })
      .expect(201);
    expect(reports.submit).toHaveBeenCalledWith(regularId, {
      boardId: TEST_USER.id,
      reason: 'PRIVACY',
      details: '',
    });
    await request(app.getHttpServer())
      .patch(`/admin/reports/${TEST_USER.id}`)
      .set('Authorization', `Bearer ${regularToken}`)
      .send(vote)
      .expect(403);
    expect(reports.review).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .patch(`/admin/reports/${TEST_USER.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(vote)
      .expect(200);
    expect(reports.review).toHaveBeenCalledWith(TEST_USER.id, TEST_USER.id, {
      status: 'RESOLVED',
      note: 'Reviewed evidence',
    });
  });

  it('returns non-cacheable totals to an allowlisted account', async () => {
    const token = jwt.sign({ sub: TEST_USER.id });
    await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect('Cache-Control', 'private, no-store')
      .expect(200, totals);
  });

  it('validates analytics ranges and restricts management writes to staff', async () => {
    const regularToken = jwt.sign({
      sub: '22222222-2222-4222-8222-222222222222',
    });
    const adminToken = jwt.sign({ sub: TEST_USER.id });
    const adminHeader = `Bearer ${adminToken}`;
    const path = `/admin/boards/${TEST_USER.id}`;
    const board = { title: 'Travel plan', destination: '', description: '' };
    await request(app.getHttpServer())
      .get('/admin/analytics?days=90')
      .set('Authorization', adminHeader)
      .expect('Cache-Control', 'private, no-store')
      .expect(200);
    expect(service.analytics).toHaveBeenCalledWith(90);
    await request(app.getHttpServer())
      .get('/admin/analytics?days=365')
      .set('Authorization', adminHeader)
      .expect(400);

    await request(app.getHttpServer())
      .patch(path)
      .set('Authorization', `Bearer ${regularToken}`)
      .send(board)
      .expect(403);
    await request(app.getHttpServer())
      .patch(path)
      .set('Authorization', adminHeader)
      .send({ ...board, visibility: 'PUBLIC' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(path)
      .set('Authorization', adminHeader)
      .send({ ...board, visibility: null })
      .expect(400);
    expect(service.updateBoard).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .patch(path)
      .set('Authorization', adminHeader)
      .send({ ...board, visibility: 'PRIVATE' })
      .expect(200);
    expect(service.updateBoard).toHaveBeenCalledWith(
      TEST_USER.id,
      { ...board, visibility: 'PRIVATE' },
      TEST_USER.id,
    );
    expect(gateway.restrictBoardRoom).toHaveBeenCalledWith(TEST_USER.id);

    await request(app.getHttpServer())
      .post(`/admin/accounts/${TEST_USER.id}/revoke-sessions`)
      .set('Authorization', `Bearer ${regularToken}`)
      .expect(403);
    expect(service.revokeAccountSessions).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .delete(`/admin/comments/${TEST_USER.id}`)
      .set('Authorization', adminHeader)
      .expect(200);
    expect(service.removePublicComment).toHaveBeenCalledWith(
      TEST_USER.id,
      TEST_USER.id,
    );
  });

  it('trims and validates the directory filters', async () => {
    const token = jwt.sign({ sub: TEST_USER.id });
    await request(app.getHttpServer())
      .get('/admin/catalog')
      .query({ catalog: 'accounts', q: '  Alex  ', page: 2 })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(service.catalog).toHaveBeenCalledWith({
      catalog: 'accounts',
      q: 'Alex',
      page: 2,
    });
    await request(app.getHttpServer())
      .get('/admin/catalog?page=0')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
    expect(service.catalog).toHaveBeenCalledTimes(1);
  });
});
