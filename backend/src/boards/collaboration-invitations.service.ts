import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, gt, inArray, isNull, lte, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  MAX_GROUP_MEMBERS,
  type CollaborationInvitation,
  type InvitationResponse,
} from '../../../shared/collaboration';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardMembers,
  boards,
  collaborationInvitations as invitations,
  conversationMembers,
  conversations,
  users,
} from '../db/schema';
import { BoardsService, type BoardTransaction } from './boards.service';
import type { InviteBoardTravelersDto } from './dto/collaboration-invitations.dto';
import { PushService } from '../push/push.service';

const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class CollaborationInvitationsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boardsService: BoardsService,
    private readonly pushService: PushService,
  ) {}

  async list(userId: string): Promise<CollaborationInvitation[]> {
    const rows = await this.db
      .select({
        id: invitations.id,
        boardId: invitations.boardId,
        boardTitle: boards.title,
        groupName: conversations.name,
        inviterName: users.name,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .innerJoin(users, eq(users.id, invitations.inviterId))
      .leftJoin(boards, eq(boards.id, invitations.boardId))
      .leftJoin(conversations, eq(conversations.id, invitations.conversationId))
      .where(
        and(
          eq(invitations.recipientId, userId),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .orderBy(asc(invitations.expiresAt), asc(invitations.id));
    return rows.map((row) => ({
      id: row.id,
      kind: row.boardId ? 'BOARD' : 'GROUP',
      title: row.boardTitle ?? row.groupName ?? MESSAGES.CHAT.GROUP_NAME,
      inviterName: row.inviterName,
      role: row.role,
      expiresAt: row.expiresAt.toISOString(),
    }));
  }

  async inviteToBoard(
    boardId: string,
    actor: AuthUser,
    dto: InviteBoardTravelersDto,
  ) {
    if (Boolean(dto.groupId) === Boolean(dto.userIds?.length)) {
      throw new BadRequestException(MESSAGES.INVITATIONS.TARGET_REQUIRED);
    }
    const { invited, boardTitle } = await this.db.transaction(async (tx) => {
      const { board } = await this.boardsService.requireWorkspaceMember(
        boardId,
        actor,
        'OWNER',
        tx,
      );
      this.boardsService.assertBoardEditable(board);
      const members = await tx
        .select({ userId: boardMembers.userId })
        .from(boardMembers)
        .where(eq(boardMembers.boardId, boardId));
      let selected = dto.userIds ?? [];
      if (dto.groupId) {
        const group = await tx.query.conversations.findFirst({
          where: and(
            eq(conversations.id, dto.groupId),
            eq(conversations.type, 'GROUP'),
          ),
        });
        const groupMembers = group ? await this.groupMembers(tx, group.id) : [];
        if (!groupMembers.some((member) => member.userId === actor.id)) {
          throw new ForbiddenException(MESSAGES.INVITATIONS.GROUP_UNAVAILABLE);
        }
        selected = groupMembers.map(({ userId }) => userId);
      }
      const existing = new Set([
        board.ownerId,
        ...members.map(({ userId }) => userId),
      ]);
      const recipients = await this.availableUsers(
        tx,
        selected.filter((id) => !existing.has(id)),
      );
      const invited = await this.createInvitations(
        tx,
        eq(invitations.boardId, boardId),
        recipients.map((recipientId) => ({
          boardId,
          recipientId,
          inviterId: actor.id,
          role: dto.role,
        })),
      );
      return { invited, boardTitle: board.title };
    });
    this.sendInvitationPush(
      invited.map(({ recipientId }) => recipientId),
      'Board invitation',
      `${actor.name} invited you to ${boardTitle}`,
      boardId,
      'BOARD',
    );
    return invited;
  }

  async inviteToGroup(
    conversationId: string,
    actorId: string,
    userIds: string[],
  ) {
    const invited = await this.db.transaction(async (tx) => {
      const group = await this.lockGroup(tx, conversationId);
      if (group.createdBy !== actorId)
        throw new ForbiddenException(MESSAGES.CHAT.GROUP_ADMIN_ONLY);
      const members = await this.groupMembers(tx, group.id);
      const existing = new Set(members.map(({ userId }) => userId));
      const recipients = await this.availableUsers(
        tx,
        userIds.filter((id) => !existing.has(id)),
      );
      if (members.length + recipients.length > MAX_GROUP_MEMBERS) {
        throw new ConflictException(MESSAGES.CHAT.TOO_MANY_MEMBERS);
      }
      return this.createInvitations(
        tx,
        eq(invitations.conversationId, group.id),
        recipients.map((recipientId) => ({
          conversationId,
          recipientId,
          inviterId: actorId,
        })),
      );
    });
    this.sendInvitationPush(
      invited.map(({ recipientId }) => recipientId),
      'Group invitation',
      'You have been invited to join a group chat',
      conversationId,
      'CONVERSATION',
    );
    return invited;
  }

  async respond(
    invitationId: string,
    userId: string,
    accept: boolean,
  ): Promise<InvitationResponse> {
    return this.db.transaction(async (tx) => {
      const where = and(
        eq(invitations.id, invitationId),
        eq(invitations.recipientId, userId),
        gt(invitations.expiresAt, new Date()),
      );
      if (!accept) {
        const [declined] = await tx
          .delete(invitations)
          .where(where)
          .returning({ id: invitations.id });
        if (!declined)
          throw new NotFoundException(MESSAGES.INVITATIONS.NOT_FOUND);
        return { boardId: null, conversationId: null };
      }

      const pending = await tx.query.collaborationInvitations.findFirst({
        where,
      });
      if (!pending) throw new NotFoundException(MESSAGES.INVITATIONS.NOT_FOUND);
      const board = pending.boardId
        ? (
            await tx
              .select()
              .from(boards)
              .where(eq(boards.id, pending.boardId))
              .for('update')
          )[0]
        : null;
      if (pending.boardId && (!board || board.completedAt)) {
        throw new NotFoundException(MESSAGES.INVITATIONS.NOT_FOUND);
      }
      if (pending.conversationId)
        await this.lockGroup(tx, pending.conversationId);
      const [invitation] = await tx
        .delete(invitations)
        .where(where)
        .returning();
      if (!invitation)
        throw new NotFoundException(MESSAGES.INVITATIONS.NOT_FOUND);

      if (board && invitation.role) {
        await this.boardsService.joinBoard(tx, board, userId, invitation.role);
      } else if (invitation.conversationId) {
        const members = await this.groupMembers(tx, invitation.conversationId);
        if (
          !members.some((member) => member.userId === userId) &&
          members.length >= MAX_GROUP_MEMBERS
        ) {
          throw new ConflictException(MESSAGES.CHAT.TOO_MANY_MEMBERS);
        }
        await tx
          .insert(conversationMembers)
          .values({ conversationId: invitation.conversationId, userId })
          .onConflictDoNothing();
      }
      return {
        boardId: invitation.boardId,
        conversationId: invitation.conversationId,
      };
    });
  }

  private async availableUsers(tx: BoardTransaction, userIds: string[]) {
    if (!userIds.length) return [];
    const rows = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, userIds), isNull(users.suspendedAt)));
    return rows.map(({ id }) => id);
  }

  private groupMembers(tx: BoardTransaction, conversationId: string) {
    return tx
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));
  }

  private async lockGroup(tx: BoardTransaction, conversationId: string) {
    const [group] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.type, 'GROUP'),
        ),
      )
      .for('update');
    if (!group)
      throw new NotFoundException(MESSAGES.CHAT.CONVERSATION_NOT_FOUND);
    return group;
  }

  private async createInvitations(
    tx: BoardTransaction,
    scope: SQL,
    entries: Omit<schema.NewCollaborationInvitation, 'expiresAt'>[],
  ) {
    if (!entries.length) return [];
    const now = new Date();
    await tx
      .delete(invitations)
      .where(and(scope, lte(invitations.expiresAt, now)));
    const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
    return tx
      .insert(invitations)
      .values(entries.map((entry) => ({ ...entry, expiresAt })))
      .onConflictDoNothing()
      .returning({ recipientId: invitations.recipientId });
  }

  private sendInvitationPush(
    recipientIds: string[],
    title: string,
    body: string,
    targetId: string,
    targetType: 'BOARD' | 'CONVERSATION',
  ): void {
    if (recipientIds.length === 0) return;
    void this.pushService.sendToUsers(recipientIds, {
      title,
      body,
      preference: 'boardInvitations',
      data: {
        type: 'COLLABORATION_INVITATION',
        targetId,
        targetType,
      },
    });
  }
}
