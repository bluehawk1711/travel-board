import { ForbiddenException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import * as schema from '../db/schema';
import { follows, followRequests, userBlocks, users } from '../db/schema';
import { BoardsService } from '../boards/boards.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FollowsService } from './follows.service';

const requester = {
  id: 'requester-id',
  name: 'Requester',
} as AuthUser;

type WhereResult = Promise<unknown[]> & {
  for: () => Promise<unknown[]>;
  limit: () => Promise<unknown[]>;
};

function fluentSelect(rowsForTable: (table: unknown) => unknown[]) {
  let table: unknown;
  return {
    from: (value: unknown) => {
      table = value;
      return {
        where: (): WhereResult => {
          const rows = Promise.resolve(rowsForTable(table));
          return Object.assign(rows, { for: () => rows, limit: () => rows });
        },
      };
    },
  };
}

function makeService({ privateProfile = true, existingRequest = false } = {}) {
  const insertedRequest = jest.fn();
  const insertedFollow = jest.fn();
  const notify = jest.fn();
  const tx = {
    select: jest.fn(() =>
      fluentSelect((table) => {
        if (table === users) return [{ id: 'target-id', privateProfile }];
        if (table === follows || table === userBlocks) return [];
        if (table === followRequests)
          return existingRequest ? [{ status: 'PENDING' }] : [];
        return [];
      }),
    ),
    insert: jest.fn(() => ({
      values: jest.fn(() => ({
        onConflictDoUpdate: jest.fn(() => {
          insertedRequest();
          return Promise.resolve();
        }),
        onConflictDoNothing: jest.fn(() => {
          insertedFollow();
          return {
            returning: jest.fn(() =>
              Promise.resolve([{ followerId: requester.id }]),
            ),
          };
        }),
      })),
    })),
    update: jest.fn((table: unknown) => ({
      set: jest.fn(() => ({
        where: jest.fn(() => ({
          returning: jest.fn(() =>
            Promise.resolve(
              table === followRequests ? [{ requesterId: requester.id }] : [],
            ),
          ),
          then: (resolve: (value: unknown[]) => unknown) =>
            Promise.resolve([]).then(resolve),
        })),
      })),
    })),
    delete: jest.fn(() => ({
      where: jest.fn(() => Promise.resolve([])),
    })),
  };
  const db = {
    transaction: jest.fn((work: (transaction: typeof tx) => unknown) =>
      work(tx),
    ),
    select: jest.fn(() => ({
      from: jest.fn(() => ({
        where: jest.fn(() => Promise.resolve([{ total: 8 }])),
      })),
    })),
    query: {
      users: {
        findFirst: jest.fn().mockResolvedValue({
          id: requester.id,
          name: requester.name,
          privateProfile: false,
        }),
      },
      follows: { findFirst: jest.fn() },
    },
  };
  const service = new FollowsService(
    db as unknown as NodePgDatabase<typeof schema>,
    {} as BoardsService,
    { notify } as unknown as NotificationsService,
    { isBlockedEither: jest.fn().mockResolvedValue(false) } as never,
  );
  return { service, db, tx, notify, insertedRequest, insertedFollow };
}

describe('FollowsService private profile access', () => {
  it('creates one follow request for a private profile and notifies its owner', async () => {
    const { service, notify, insertedRequest, insertedFollow } = makeService();

    await expect(service.followUser(requester, 'target-id')).resolves.toEqual({
      following: false,
      requested: true,
      followerCount: 8,
    });

    expect(insertedRequest).toHaveBeenCalledTimes(1);
    expect(insertedFollow).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'target-id',
        type: 'FOLLOW_REQUEST',
        actorId: requester.id,
      }),
    );
  });

  it('does not duplicate a pending request or its notification', async () => {
    const { service, notify, insertedRequest } = makeService({
      existingRequest: true,
    });

    await service.followUser(requester, 'target-id');

    expect(insertedRequest).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('accepts a pending request and creates the follow', async () => {
    const { service, notify, insertedFollow } = makeService({
      existingRequest: true,
    });

    await expect(
      service.acceptRequest(
        { id: 'target-id', name: 'Target' } as AuthUser,
        requester.id,
      ),
    ).resolves.toEqual({ accepted: true, followerCount: 8 });

    expect(insertedFollow).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: requester.id,
        type: 'NEW_FOLLOWER',
        actorId: 'target-id',
      }),
    );
  });

  it('follows a public profile directly', async () => {
    const { service, notify, insertedRequest, insertedFollow } = makeService({
      privateProfile: false,
    });

    await expect(service.followUser(requester, 'target-id')).resolves.toEqual({
      following: true,
      requested: false,
      followerCount: 8,
    });

    expect(insertedFollow).toHaveBeenCalledTimes(1);
    expect(insertedRequest).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'NEW_FOLLOWER' }),
    );
  });

  it('does not expose a private profile follower list to a non-follower', async () => {
    const { service, db } = makeService();
    db.query.users.findFirst.mockResolvedValue({
      id: 'target-id',
      privateProfile: true,
    });
    db.query.follows.findFirst.mockResolvedValue(undefined);

    await expect(service.userFollowers('target-id')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
