import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BoardsController } from '../src/boards/boards.controller';
import { BoardChecklistPushService } from '../src/boards/board-checklist-push.service';
import { BoardPlacePushService } from '../src/boards/board-place-push.service';
import { BoardsGateway } from '../src/boards/boards.gateway';
import { BoardsService } from '../src/boards/boards.service';
import { ChatGateway } from '../src/chat/chat.gateway';
import type { AuthUser } from '../src/auth/auth.service';
import type { BatchItemsDto } from '../src/boards/dto/batch-items.dto';
import type { CreateBoardDto } from '../src/boards/dto/create-board.dto';
import type { UpdateBoardDto } from '../src/boards/dto/update-board.dto';
import {
  createHttpTestApp,
  TEST_JWT_SECRET,
  TEST_USER,
} from './helpers/http-app';

/**
 * HTTP-level tests for the boards surface: the global JWT guard, the global
 * validation pipe and the socket broadcast contract, with a faked service.
 */

const ITEM_ID = '22222222-2222-4222-8222-222222222222';
const SECTION_ID = '33333333-3333-4333-8333-333333333333';

const mockBoardsService = {
  findMine: jest.fn<Promise<unknown[]>, [AuthUser]>(),
  create: jest.fn<Promise<{ id: string }>, [AuthUser, CreateBoardDto]>(),
  update: jest.fn<Promise<unknown>, [string, AuthUser, UpdateBoardDto]>(),
  findOne: jest.fn<Promise<unknown>, [string, AuthUser | undefined]>(),
  batchMoveItems: jest.fn<
    Promise<{ moved: string[]; copied: string[] }>,
    [string, AuthUser, BatchItemsDto]
  >(),
  bulkDeleteItems: jest.fn<
    Promise<{ deletedIds: string[] }>,
    [string, AuthUser, string[]]
  >(),
  toggleLike: jest.fn<
    Promise<{ liked: boolean; likeCount: number }>,
    [string, AuthUser]
  >(),
  updateMemberPermissions: jest.fn<
    Promise<{
      permissions: {
        editBoardContent: boolean;
        editBoardContentOverride: boolean | null;
      };
    }>,
    [string, string, AuthUser, boolean | null]
  >(),
};

const mockBoardsGateway = {
  broadcastBoardChange: jest.fn(),
  restrictBoardRoom: jest.fn(),
};

describe('Boards HTTP surface', () => {
  let app: INestApplication<App>;
  let token: string;

  beforeAll(async () => {
    app = (await createHttpTestApp({
      controllers: [BoardsController],
      providers: [
        { provide: BoardsService, useValue: mockBoardsService },
        {
          provide: BoardPlacePushService,
          useValue: {
            added: jest.fn(),
            updated: jest.fn(),
            removed: jest.fn(),
          },
        },
        {
          provide: BoardChecklistPushService,
          useValue: { changed: jest.fn() },
        },
        { provide: BoardsGateway, useValue: mockBoardsGateway },
        {
          provide: ChatGateway,
          useValue: {
            broadcastConversationsChanged: jest.fn(),
            broadcastInvitationsChanged: jest.fn(),
          },
        },
      ],
    })) as INestApplication<App>;

    const jwt = new JwtService({ secret: TEST_JWT_SECRET });
    token = jwt.sign({ sub: TEST_USER.id, email: TEST_USER.email });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('validates a bulk delete and broadcasts the deleted stops once', async () => {
    const url = '/boards/board-1/items/bulk-delete';
    const authorization = `Bearer ${token}`;
    await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', authorization)
      .send({ itemIds: [ITEM_ID, ITEM_ID] })
      .expect(400);
    expect(mockBoardsService.bulkDeleteItems).not.toHaveBeenCalled();

    mockBoardsService.bulkDeleteItems.mockResolvedValue({
      deletedIds: [ITEM_ID],
    });
    await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', authorization)
      .send({ itemIds: [ITEM_ID] })
      .expect(200, { deletedIds: [ITEM_ID] });
    expect(mockBoardsService.bulkDeleteItems).toHaveBeenCalledWith(
      'board-1',
      TEST_USER,
      [ITEM_ID],
    );
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledTimes(1);
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'items:removed',
        boardId: 'board-1',
        itemIds: [ITEM_ID],
      }),
    );
  });

  it('archives a board through PATCH and broadcasts the change', async () => {
    mockBoardsService.update.mockResolvedValue({
      id: 'board-1',
      archivedAt: '2026-12-03T00:00:00.000Z',
    });

    const response = await request(app.getHttpServer())
      .patch('/boards/board-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ archived: true });

    expect(response.status).toBe(200);
    expect(mockBoardsService.update).toHaveBeenCalledWith(
      'board-1',
      TEST_USER,
      expect.objectContaining({ archived: true }),
    );
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'board:updated', boardId: 'board-1' }),
    );
  });

  it('rejects an archive flag that is not a boolean', async () => {
    const response = await request(app.getHttpServer())
      .patch('/boards/board-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ archived: 'yes' });

    expect(response.status).toBe(400);
    expect(mockBoardsService.update).not.toHaveBeenCalled();
  });

  it('protects private routes — anonymous callers get 401', async () => {
    const response = await request(app.getHttpServer()).get('/boards/mine');

    expect(response.status).toBe(401);
    expect(mockBoardsService.findMine).not.toHaveBeenCalled();
  });

  it('lists my boards for an authenticated caller', async () => {
    mockBoardsService.findMine.mockResolvedValue([{ id: 'board-1' }]);

    const response = await request(app.getHttpServer())
      .get('/boards/mine')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ id: 'board-1' }]);
    expect(mockBoardsService.findMine).toHaveBeenCalledWith(TEST_USER);
  });

  it('serves a public board to anonymous callers', async () => {
    mockBoardsService.findOne.mockResolvedValue({ id: 'board-1' });

    const response = await request(app.getHttpServer()).get('/boards/board-1');

    expect(response.status).toBe(200);
    expect(mockBoardsService.findOne).toHaveBeenCalledWith(
      'board-1',
      undefined,
    );
  });

  it('rejects a board payload that fails DTO validation', async () => {
    const response = await request(app.getHttpServer())
      .post('/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: '', boardType: 'NOT_A_TYPE' });

    expect(response.status).toBe(400);
    expect(mockBoardsService.create).not.toHaveBeenCalled();
  });

  it('creates a board for the authenticated caller', async () => {
    mockBoardsService.create.mockResolvedValue({ id: 'board-1' });

    const response = await request(app.getHttpServer())
      .post('/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Kyoto in spring', boardType: 'ITINERARY' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 'board-1' });
    expect(mockBoardsService.create).toHaveBeenCalledWith(
      TEST_USER,
      expect.objectContaining({ title: 'Kyoto in spring' }),
    );
  });

  it('validates and applies a member content permission override', async () => {
    const permissions = {
      editBoardContent: true,
      editBoardContentOverride: true,
    };
    mockBoardsService.updateMemberPermissions
      .mockResolvedValueOnce({ permissions })
      .mockResolvedValueOnce({
        permissions: {
          editBoardContent: false,
          editBoardContentOverride: null,
        },
      });

    await request(app.getHttpServer())
      .patch('/boards/board-1/members/member-1/permissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ editBoardContent: 'yes' })
      .expect(400);
    expect(mockBoardsService.updateMemberPermissions).not.toHaveBeenCalled();

    const response = await request(app.getHttpServer())
      .patch('/boards/board-1/members/member-1/permissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ editBoardContent: true })
      .expect(200);

    expect(response.body).toEqual({ permissions });
    expect(mockBoardsService.updateMemberPermissions).toHaveBeenCalledWith(
      'board-1',
      'member-1',
      TEST_USER,
      true,
    );
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'board:updated', boardId: 'board-1' }),
    );

    const reset = await request(app.getHttpServer())
      .patch('/boards/board-1/members/member-1/permissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ editBoardContent: null })
      .expect(200);
    expect(reset.body).toEqual({
      permissions: { editBoardContent: false, editBoardContentOverride: null },
    });
    expect(mockBoardsService.updateMemberPermissions).toHaveBeenLastCalledWith(
      'board-1',
      'member-1',
      TEST_USER,
      null,
    );
  });

  it('rejects a bulk stop action with malformed ids', async () => {
    const response = await request(app.getHttpServer())
      .patch('/boards/board-1/items/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({ moves: [{ itemId: 'not-a-uuid', sectionId: SECTION_ID }] });

    expect(response.status).toBe(400);
    expect(mockBoardsService.batchMoveItems).not.toHaveBeenCalled();
  });

  it('moves stops in one request and broadcasts one event', async () => {
    mockBoardsService.batchMoveItems.mockResolvedValue({
      moved: [ITEM_ID],
      copied: [],
    });

    const response = await request(app.getHttpServer())
      .patch('/boards/board-1/items/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({ moves: [{ itemId: ITEM_ID, sectionId: SECTION_ID }] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ moved: [ITEM_ID], copied: [] });
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledTimes(1);
    expect(mockBoardsGateway.broadcastBoardChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'items:moved',
        boardId: 'board-1',
        actorId: TEST_USER.id,
        itemIds: [ITEM_ID],
      }),
    );
  });
});
