import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardsService } from './boards.service';
import { BoardAnnouncementsService } from './board-announcements.service';

const member = {
  id: 'member-id',
  email: 'member@example.test',
  name: 'Member',
  bio: null,
  avatarUrl: null,
} as AuthUser;

function makeService() {
  const db = {
    query: {
      boardAnnouncements: { findFirst: jest.fn() },
      boardAnnouncementReads: { findFirst: jest.fn() },
    },
    select: jest.fn(),
    insert: jest.fn(),
  };
  const boards = {
    requireWorkspaceMember: jest.fn().mockResolvedValue({
      board: { id: 'board-id', ownerId: 'owner-id', completedAt: null },
      role: 'EDITOR',
    }),
    assertBoardEditable: jest.fn(),
  };
  const notifications = { notifyMany: jest.fn() };
  const service = new BoardAnnouncementsService(
    db as unknown as NodePgDatabase<typeof schema>,
    boards as unknown as BoardsService,
    notifications as unknown as NotificationsService,
  );
  return { service, db, boards, notifications };
}

describe('BoardAnnouncementsService', () => {
  it('requires effective editor access before creating an announcement', async () => {
    const { service, db, boards } = makeService();
    boards.requireWorkspaceMember.mockRejectedValueOnce(
      new ForbiddenException(),
    );

    await expect(
      service.create('board-id', member, {
        title: 'Meet here',
        content: 'The south entrance.',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.select).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('marks a member read once and returns the existing receipt on retry', async () => {
    const { service, db } = makeService();
    const readAt = new Date('2026-12-08T10:00:00.000Z');
    db.query.boardAnnouncements.findFirst.mockResolvedValue({
      id: 'announcement-id',
      boardId: 'board-id',
    });
    db.insert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        onConflictDoNothing: jest.fn().mockReturnValue({
          returning: jest.fn().mockResolvedValue([]),
        }),
      }),
    });
    db.query.boardAnnouncementReads.findFirst.mockResolvedValue({ readAt });

    await expect(
      service.markRead('board-id', 'announcement-id', member),
    ).resolves.toEqual({ readAt: readAt.toISOString() });
    expect(db.query.boardAnnouncementReads.findFirst).toHaveBeenCalledTimes(1);
  });

  it('does not mark an announcement from another board as read', async () => {
    const { service, db } = makeService();
    db.query.boardAnnouncements.findFirst.mockResolvedValue(undefined);
    db.insert.mockReturnValue({ values: jest.fn() });

    await expect(
      service.markRead('board-id', 'foreign-announcement', member),
    ).rejects.toThrow('Announcement not found');
    expect(db.insert).not.toHaveBeenCalled();
  });
});
