import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { PushService } from '../push/push.service';
import { BoardsService } from './boards.service';
import { BoardChecklistsService } from './board-checklists.service';

const viewer = {
  id: 'viewer-id',
  email: 'viewer@example.test',
  name: 'Viewer',
  bio: null,
  avatarUrl: null,
} as AuthUser;

const sharedGroup = {
  id: 'group-id',
  boardId: 'board-id',
  title: 'Before we go',
  visibility: 'SHARED',
  position: 0,
  createdBy: 'owner-id',
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeService() {
  const db = {
    query: {
      boardChecklistGroups: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      boardChecklistTasks: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
    },
    update: jest.fn(),
    transaction: jest.fn(),
  };
  const boards = {
    requireWorkspaceMember: jest.fn().mockResolvedValue({
      board: { id: 'board-id', ownerId: 'owner-id', completedAt: null },
      role: 'VIEWER',
    }),
    assertBoardEditable: jest.fn(),
  };
  const push = { sendToUser: jest.fn().mockResolvedValue(undefined) };
  const service = new BoardChecklistsService(
    db as unknown as NodePgDatabase<typeof schema>,
    boards as unknown as BoardsService,
    push as unknown as PushService,
  );
  return { service, db, boards, push };
}

function mockUpdate(db: ReturnType<typeof makeService>['db'], result: object) {
  const returning = jest.fn().mockResolvedValue([result]);
  const where = jest.fn(() => ({ returning }));
  const set = jest.fn(() => ({ where }));
  db.update.mockReturnValue({ set });
  return { set, where, returning };
}

describe('BoardChecklistsService', () => {
  it('applies only the selected experience template groups', async () => {
    const { service, db, boards } = makeService();
    boards.requireWorkspaceMember.mockResolvedValue({
      board: {
        id: 'board-id',
        ownerId: 'owner-id',
        completedAt: null,
        experienceType: 'HIKING',
        activityPreferences: [],
      },
      role: 'OWNER',
    });
    db.query.boardChecklistGroups.findMany.mockResolvedValue([]);
    const values = jest.fn(() =>
      Object.assign(Promise.resolve(), {
        returning: jest.fn().mockResolvedValue([{ id: 'created-group-id' }]),
      }),
    );
    db.transaction.mockImplementation(
      (callback: (tx: { insert: jest.Mock }) => Promise<unknown>) =>
        callback({ insert: jest.fn(() => ({ values })) }),
    );
    const list = jest.spyOn(service, 'list').mockResolvedValue([]);

    await service.applyTemplate('board-id', viewer, {
      groupKeys: ['hike-safety'],
    });

    expect(list).toHaveBeenCalledWith('board-id', viewer);
    expect(values).toHaveBeenCalledTimes(2);
    expect(values).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Check trail conditions and closures',
        }),
      ]),
    );
  });

  it('does not duplicate starter lists that already exist', async () => {
    const { service, db, boards } = makeService();
    boards.requireWorkspaceMember.mockResolvedValue({
      board: {
        id: 'board-id',
        ownerId: 'owner-id',
        completedAt: null,
        experienceType: 'HIKING',
        activityPreferences: [],
      },
      role: 'OWNER',
    });
    db.query.boardChecklistGroups.findMany.mockResolvedValue([
      { title: 'Trail safety' },
    ]);
    const list = jest.spyOn(service, 'list').mockResolvedValue([]);

    await service.applyTemplate('board-id', viewer, {
      groupKeys: ['hike-safety'],
    });

    expect(db.transaction).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledWith('board-id', viewer);
  });

  it('limits private lists to their creator in the returned data', async () => {
    const { service, db, boards } = makeService();
    db.query.boardChecklistGroups.findMany.mockResolvedValue([
      sharedGroup,
      {
        ...sharedGroup,
        id: 'own-private',
        visibility: 'PRIVATE',
        createdBy: viewer.id,
      },
      {
        ...sharedGroup,
        id: 'other-private',
        visibility: 'PRIVATE',
        createdBy: 'other-user',
      },
    ]);
    db.query.boardChecklistTasks.findMany.mockResolvedValue([]);

    const result = await service.list('board-id', viewer);

    expect(boards.requireWorkspaceMember).toHaveBeenCalledWith(
      'board-id',
      viewer,
    );
    expect(result.map(({ id }) => id)).toEqual(['group-id', 'own-private']);
  });

  it('lets an assigned board member complete their shared task', async () => {
    const { service, db, boards } = makeService();
    const task = {
      id: 'task-id',
      groupId: sharedGroup.id,
      title: 'Book the train',
      assignedTo: viewer.id,
      completed: false,
    };
    db.query.boardChecklistTasks.findFirst.mockResolvedValue(task);
    db.query.boardChecklistGroups.findFirst.mockResolvedValue(sharedGroup);
    const updated = { ...task, completed: true, completedBy: viewer.id };
    const { set } = mockUpdate(db, updated);

    await expect(
      service.updateTask('board-id', task.id, viewer, { completed: true }),
    ).resolves.toEqual(updated);

    expect(boards.requireWorkspaceMember).toHaveBeenCalledTimes(2);
    expect(boards.requireWorkspaceMember).toHaveBeenLastCalledWith(
      'board-id',
      viewer,
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ completed: true }),
    );
  });

  it('does not let an unassigned viewer edit a shared task', async () => {
    const { service, db, boards } = makeService();
    db.query.boardChecklistTasks.findFirst.mockResolvedValue({
      id: 'task-id',
      groupId: sharedGroup.id,
      title: 'Book the train',
      assignedTo: 'someone-else',
      completed: false,
    });
    db.query.boardChecklistGroups.findFirst.mockResolvedValue(sharedGroup);
    boards.requireWorkspaceMember
      .mockResolvedValueOnce({ board: { completedAt: null }, role: 'VIEWER' })
      .mockRejectedValueOnce(new ForbiddenException());

    await expect(
      service.updateTask('board-id', 'task-id', viewer, { completed: true }),
    ).rejects.toThrow(ForbiddenException);
    expect(db.update).not.toHaveBeenCalled();
  });

  it('does not assign a personal task to another board member', async () => {
    const { service, db } = makeService();
    db.query.boardChecklistGroups.findFirst.mockResolvedValue({
      ...sharedGroup,
      visibility: 'PRIVATE',
      createdBy: viewer.id,
    });

    await expect(
      service.createTask('board-id', 'group-id', viewer, {
        title: 'Pack medication',
        assignedTo: 'other-member',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(db.query.boardChecklistTasks.findMany).not.toHaveBeenCalled();
  });
});
