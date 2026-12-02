import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { BoardsService } from '../boards/boards.service';
import { BoardsGateway } from '../boards/boards.gateway';
import { ChatService } from '../chat/chat.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { AdminGuard } from './admin.guard';

const {
  adminActions,
  users,
  boards,
  boardMembers,
  refreshTokens,
  conversations,
  conversationMembers,
} = schema;
const pageSize = 20;

@Injectable()
export class AdminControlsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly access: AdminGuard,
    private readonly boardService: BoardsService,
    private readonly gateway: BoardsGateway,
  ) {}

  capabilities(actorId: string) {
    return { manageStaff: this.access.isBootstrap(actorId) };
  }

  async audit(page: number) {
    const rows = await this.db
      .select()
      .from(adminActions)
      .orderBy(desc(adminActions.createdAt), desc(adminActions.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return { rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
  }

  async setStaff(actorId: string, id: string, enabled: boolean) {
    if (!this.access.isBootstrap(actorId))
      throw new ForbiddenException(MESSAGES.ADMIN.BOOTSTRAP_REQUIRED);
    if (this.access.isBootstrap(id))
      throw new ForbiddenException(MESSAGES.ADMIN.PROTECTED_ACCOUNT);
    return this.db.transaction(async (tx) => {
      const [account] = await tx
        .select()
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      if (enabled && account.suspendedAt)
        throw new BadRequestException(MESSAGES.ADMIN.SUSPENDED_ACCOUNT);
      if (enabled !== account.adminStaff) {
        await tx
          .update(users)
          .set({ adminStaff: enabled })
          .where(eq(users.id, id));
        await tx.insert(adminActions).values({
          actorId,
          targetId: id,
          action: enabled ? 'staff.granted' : 'staff.revoked',
        });
      }
      return { id, adminStaff: enabled };
    });
  }

  async setAccountState(actorId: string, id: string, suspend: boolean) {
    if (this.access.isBootstrap(id) || actorId === id)
      throw new ForbiddenException(MESSAGES.ADMIN.PROTECTED_ACCOUNT);
    const suspendedAt = await this.db.transaction(async (tx) => {
      const [account] = await tx
        .select({
          adminStaff: users.adminStaff,
          suspendedAt: users.suspendedAt,
        })
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      if (account.adminStaff)
        throw new ForbiddenException(MESSAGES.ADMIN.PROTECTED_ACCOUNT);
      if (Boolean(account.suspendedAt) === suspend) return account.suspendedAt;
      const time = new Date();
      await tx
        .update(users)
        .set({
          suspendedAt: suspend ? time : null,
          updatedAt: time,
          sessionVersion: sql`${users.sessionVersion} + 1`,
        })
        .where(eq(users.id, id));
      await tx
        .update(refreshTokens)
        .set({ revokedAt: time })
        .where(eq(refreshTokens.userId, id));
      await tx.insert(adminActions).values({
        actorId,
        targetId: id,
        action: suspend ? 'account.suspended' : 'account.restored',
      });
      return suspend ? time : null;
    });
    if (suspend) await this.gateway.disconnectAccount(id);
    return { id, suspendedAt };
  }

  async deleteAccount(actorId: string, id: string, confirmId: string) {
    if (id !== confirmId)
      throw new BadRequestException(MESSAGES.ADMIN.ACCOUNT_CONFIRMATION);
    if (this.access.isBootstrap(id) || actorId === id)
      throw new ForbiddenException(MESSAGES.ADMIN.PROTECTED_ACCOUNT);
    const ownedBoards = await this.db.transaction(async (tx) => {
      const [account] = await tx
        .select({ adminStaff: users.adminStaff })
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      if (account.adminStaff)
        throw new ForbiddenException(MESSAGES.ADMIN.PROTECTED_ACCOUNT);
      const owned = await tx
        .select({ id: boards.id })
        .from(boards)
        .where(eq(boards.ownerId, id));
      await tx.delete(users).where(eq(users.id, id));
      await tx
        .insert(adminActions)
        .values({ actorId, targetId: id, action: 'account.deleted' });
      return owned;
    });
    await this.boardService.bumpFeedVersion();
    const at = new Date().toISOString();
    for (const board of ownedBoards) {
      this.gateway.broadcastBoardChange({
        type: 'board:removed',
        boardId: board.id,
        actorId,
        at,
      });
    }
    await this.gateway.disconnectAccount(id);
    return { id };
  }

  async collaborators(boardId: string, page: number) {
    const [board] = await this.db
      .select({ ownerId: boards.ownerId })
      .from(boards)
      .where(eq(boards.id, boardId));
    if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    const rows = await this.db
      .select({ id: users.id, name: users.name, role: boardMembers.role })
      .from(boardMembers)
      .innerJoin(users, eq(boardMembers.userId, users.id))
      .where(eq(boardMembers.boardId, boardId))
      .orderBy(asc(users.name), asc(users.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return {
      ownerId: board.ownerId,
      rows: rows.slice(0, pageSize),
      hasNext: rows.length > pageSize,
    };
  }

  async updateCollaborator(
    actorId: string,
    boardId: string,
    memberId: string,
    role: 'EDITOR' | 'VIEWER' | null,
  ) {
    const chatIds = await this.db.transaction(async (tx) => {
      const [board] = await tx
        .select({ ownerId: boards.ownerId })
        .from(boards)
        .where(eq(boards.id, boardId))
        .for('update');
      if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
      if (board.ownerId === memberId)
        throw new ForbiddenException(MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE);
      const [account] = await tx
        .select({ suspendedAt: users.suspendedAt })
        .from(users)
        .where(eq(users.id, memberId))
        .for('key share');
      if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      const chats = tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(
          and(
            eq(conversations.boardId, boardId),
            eq(conversations.type, 'BOARD'),
          ),
        );
      let removedChats: { id: string }[] = [];
      if (role) {
        if (account.suspendedAt)
          throw new BadRequestException(MESSAGES.ADMIN.SUSPENDED_ACCOUNT);
        const [member] = await tx
          .insert(boardMembers)
          .values({ boardId, userId: memberId, role })
          .onConflictDoUpdate({
            target: [boardMembers.boardId, boardMembers.userId],
            set: { role },
            setWhere: ne(boardMembers.role, 'OWNER'),
          })
          .returning({ id: boardMembers.userId });
        if (!member)
          throw new ForbiddenException(
            MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE,
          );
      } else {
        const [member] = await tx
          .delete(boardMembers)
          .where(
            and(
              eq(boardMembers.boardId, boardId),
              eq(boardMembers.userId, memberId),
              ne(boardMembers.role, 'OWNER'),
            ),
          )
          .returning({ id: boardMembers.userId });
        if (!member)
          throw new NotFoundException(MESSAGES.ADMIN.MEMBER_NOT_FOUND);
        removedChats = await tx
          .delete(conversationMembers)
          .where(
            and(
              eq(conversationMembers.userId, memberId),
              inArray(conversationMembers.conversationId, chats),
            ),
          )
          .returning({ id: conversationMembers.conversationId });
      }
      await tx.insert(adminActions).values({
        actorId,
        targetId: boardId,
        action: role
          ? `board.collaborator.${role.toLowerCase()}:${memberId}`
          : `board.collaborator.removed:${memberId}`,
      });
      return removedChats;
    });
    if (!role)
      await this.gateway.evictAccountFromRooms(memberId, [
        BoardsGateway.room(boardId),
        ...chatIds.map(({ id }) => ChatService.room(id)),
      ]);
    this.gateway.broadcastBoardChange({
      type: 'board:updated',
      boardId,
      actorId,
      at: new Date().toISOString(),
    });
    return { id: memberId, role };
  }
}
