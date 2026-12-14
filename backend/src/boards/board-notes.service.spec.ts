import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';
import { BoardNotesService } from './board-notes.service';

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
      boardNotes: { findFirst: jest.fn() },
      boardItems: { findFirst: jest.fn() },
      boardSections: { findFirst: jest.fn() },
    },
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const boards = {
    requireWorkspaceMember: jest.fn().mockResolvedValue({
      board: { id: 'board-id', completedAt: null },
      role: 'EDITOR',
    }),
    assertBoardEditable: jest.fn(),
  };
  const service = new BoardNotesService(
    db as unknown as NodePgDatabase<typeof schema>,
    boards as unknown as BoardsService,
  );
  return { service, db, boards };
}

describe('BoardNotesService', () => {
  it('requires effective editor access before creating shared notes', async () => {
    const { service, db, boards } = makeService();
    boards.requireWorkspaceMember.mockRejectedValueOnce(
      new ForbiddenException(),
    );

    await expect(
      service.create('board-id', member, {
        title: 'Arrival',
        content: 'Meet at the west entrance.',
        visibility: 'SHARED',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(boards.requireWorkspaceMember).toHaveBeenCalledWith(
      'board-id',
      member,
      'EDITOR',
    );
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('hides a personal note from other board members', async () => {
    const { service, db } = makeService();
    db.query.boardNotes.findFirst.mockResolvedValue({
      id: 'note-id',
      boardId: 'board-id',
      visibility: 'PRIVATE',
      createdBy: 'another-member',
    });

    await expect(
      service.update('board-id', 'note-id', member, { content: 'Changed' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.update).not.toHaveBeenCalled();
  });

  it('rejects a place reference from another board before inserting a note', async () => {
    const { service, db } = makeService();
    db.query.boardItems.findFirst.mockResolvedValue(undefined);

    await expect(
      service.create('board-id', member, {
        title: 'Arrival',
        content: 'Meet here.',
        visibility: 'PRIVATE',
        relatedItemId: 'foreign-item',
      }),
    ).rejects.toThrow('The selected place or day is not on this board');
    expect(db.insert).not.toHaveBeenCalled();
  });
});
