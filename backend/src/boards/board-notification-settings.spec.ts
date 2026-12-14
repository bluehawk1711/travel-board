import { NotFoundException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';
import { BoardNotificationSettingsService } from './board-notification-settings';

const viewer = { id: 'viewer-id' } as AuthUser;

function fixture() {
  const table = schema.boardNotificationSettings;
  const returning = jest.fn().mockResolvedValue([{ muted: true }]);
  const conflict = jest.fn().mockReturnValue({ returning });
  const values = jest.fn().mockReturnValue({ onConflictDoUpdate: conflict });
  const insert = jest.fn().mockReturnValue({ values });
  const findFirst = jest.fn().mockResolvedValue(undefined);
  const db = {
    query: { boardNotificationSettings: { findFirst } },
    insert,
    transaction: jest.fn(),
  };
  db.transaction.mockImplementation(
    (operation: (tx: typeof db) => Promise<unknown>) => operation(db),
  );
  const requireWorkspaceMember = jest
    .fn()
    .mockResolvedValue({ board: { completedAt: new Date() }, role: 'VIEWER' });
  const service = new BoardNotificationSettingsService(
    db as unknown as NodePgDatabase<typeof schema>,
    { requireWorkspaceMember } as unknown as BoardsService,
  );
  return {
    service,
    db,
    table,
    findFirst,
    insert,
    values,
    requireWorkspaceMember,
  };
}

describe('BoardNotificationSettingsService', () => {
  it('requires current membership before reading a private preference', async () => {
    const { service, findFirst, requireWorkspaceMember } = fixture();
    requireWorkspaceMember.mockRejectedValueOnce(new NotFoundException());
    await expect(service.get('board-id', viewer)).rejects.toThrow(
      NotFoundException,
    );
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('defaults to receiving board push alerts when no preference exists', async () => {
    const { service } = fixture();
    await expect(service.get('board-id', viewer)).resolves.toEqual({
      muted: false,
    });
  });

  it('allows a viewer to update only their own preference on a completed board', async () => {
    const { service, db, table, insert, values, requireWorkspaceMember } =
      fixture();
    await expect(service.update('board-id', viewer, true)).resolves.toEqual({
      muted: true,
    });
    expect(requireWorkspaceMember).toHaveBeenCalledWith(
      'board-id',
      viewer,
      undefined,
      db,
    );
    expect(insert).toHaveBeenCalledWith(table);
    expect(values).toHaveBeenCalledWith({
      boardId: 'board-id',
      userId: viewer.id,
      muted: true,
    });
  });

  it('rejects a revoked membership before inserting a preference', async () => {
    const { service, insert, requireWorkspaceMember } = fixture();
    requireWorkspaceMember.mockRejectedValueOnce(new NotFoundException());
    await expect(service.update('board-id', viewer, true)).rejects.toThrow(
      NotFoundException,
    );
    expect(insert).not.toHaveBeenCalled();
  });
});
