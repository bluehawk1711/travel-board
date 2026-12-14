import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { isUUID } from 'class-validator';
import { createHash } from 'node:crypto';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import {
  MAX_GROUP_MEMBERS,
  type ChatPoll,
  type PollDraft,
} from '../../../shared/collaboration';
import {
  canonicalizeUserMentions,
  chatMessagePreview,
  MAX_CHAT_MENTIONS,
  parseUserMentionIds,
} from '../../../shared/chat-mentions';
import type { BoardTransaction } from '../boards/boards.service';
import { addBoardChatMembers } from './board-conversation';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardMembers,
  boards,
  chatPollVotes,
  conversationMembers,
  conversations,
  messages,
  users,
} from '../db/schema';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { MESSAGES } from '../common/messages';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { ChatImagesService } from './chat-images.service';
import { validateImageFile } from '../uploads/image-file';
import { BlocksService } from '../social/blocks.service';

const ROOM_PREFIX = 'conv:';
const PRESENCE_TTL_SECONDS = 120;
const messageFields = {
  id: messages.id,
  conversationId: messages.conversationId,
  senderId: messages.senderId,
  senderName: users.name,
  senderAvatarUrl: users.avatarUrl,
  body: messages.body,
  createdAt: messages.createdAt,
  hasImage: sql<boolean>`${messages.image} is not null`,
};

/** Shape broadcast over sockets and returned by the REST API. */
export interface MessagePayload {
  id: number;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  body: string;
  hasImage: boolean;
  poll?: ChatPoll;
  createdAt: Date;
}

export interface ConversationSummary {
  id: string;
  type: 'DIRECT' | 'GROUP' | 'BOARD';
  boardId: string | null;
  name: string | null;
  createdAt: Date;
  updatedAt: Date;
  members: { userId: string; name: string; avatarUrl: string | null }[];
  lastMessage: MessagePayload | null;
  unreadCount: number;
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly notifications: NotificationsService,
    private readonly images: ChatImagesService,
    private readonly blocks: BlocksService,
  ) {}

  static room(conversationId: string): string {
    return `${ROOM_PREFIX}${conversationId}`;
  }

  // ── Conversation listing & detail ─────────────────────────

  async listConversations(userId: string): Promise<ConversationSummary[]> {
    const convIds = await this.getUserConversationIds(userId);
    if (convIds.length === 0) return [];
    const convs = await this.db
      .select({
        ...getTableColumns(conversations),
        name: sql<
          string | null
        >`coalesce(${boards.title}, ${conversations.name})`,
      })
      .from(conversations)
      .leftJoin(boards, eq(boards.id, conversations.boardId))
      .where(inArray(conversations.id, convIds));

    const [lastMessages, unreadRows, participantRows] = await Promise.all([
      this.lastMessagePerConversation(convIds),
      this.unreadCounts(userId, convIds),
      this.participants(convIds),
    ]);

    const lastByConv = new Map(
      lastMessages.map((m) => [m.conversationId, m as MessagePayload]),
    );
    const unreadByConv = new Map(
      unreadRows.map((r) => [r.conversationId, Number(r.count)]),
    );
    const participantsByConv = new Map<
      string,
      ConversationSummary['members']
    >();
    for (const p of participantRows) {
      const list = participantsByConv.get(p.conversationId) ?? [];
      list.push({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl });
      participantsByConv.set(p.conversationId, list);
    }

    const summaries: ConversationSummary[] = convs.map((conv) => ({
      ...conv,
      members: participantsByConv.get(conv.id) ?? [],
      lastMessage: lastByConv.get(conv.id) ?? null,
      unreadCount: unreadByConv.get(conv.id) ?? 0,
    }));
    // Most recent activity first.
    summaries.sort((a, b) => {
      const aKey = a.lastMessage?.id ?? 0;
      const bKey = b.lastMessage?.id ?? 0;
      if (aKey !== bKey) {
        return bKey - aKey;
      }
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });
    return summaries;
  }

  async getConversationDetail(userId: string, conversationId: string) {
    const conv = await this.db.query.conversations.findFirst({
      where: eq(conversations.id, conversationId),
      with: { board: { columns: { title: true } } },
    });
    if (!conv) {
      throw new NotFoundException(MESSAGES.CHAT.CONVERSATION_NOT_FOUND);
    }
    await this.assertMember(userId, conversationId);
    const memberRows = await this.db
      .select({
        userId: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(inArray(users.id, await this.getRecipientIds(conversationId)));
    const { board, ...detail } = conv;
    return {
      ...detail,
      name: board?.title ?? detail.name,
      members: memberRows,
    };
  }

  // ── Conversation creation ─────────────────────────────────

  async getOrCreateDirect(userId: string, otherUserId: string) {
    if (userId === otherUserId) {
      throw new BadRequestException(MESSAGES.CHAT.SELF_DM);
    }
    const other = await this.db.query.users.findFirst({
      columns: { id: true },
      where: eq(users.id, otherUserId),
    });
    if (!other) {
      throw new NotFoundException(MESSAGES.CHAT.USER_NOT_FOUND);
    }

    const conv = await this.db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.id, [userId, otherUserId]))
        .orderBy(users.id)
        .for('update');
      if (await this.blocks.isBlockedEither(userId, otherUserId)) {
        throw new ForbiddenException(MESSAGES.SOCIAL.USER_BLOCKED);
      }
      const existing = await this.findDirectConversation(
        tx,
        userId,
        otherUserId,
      );
      if (existing) return existing;
      const [created] = await tx
        .insert(conversations)
        .values({ type: 'DIRECT', createdBy: userId })
        .returning();
      await tx.insert(conversationMembers).values([
        { conversationId: created.id, userId },
        { conversationId: created.id, userId: otherUserId },
      ]);
      return created;
    });
    return this.getConversationDetail(userId, conv.id);
  }

  async createGroup(userId: string, dto: CreateConversationDto) {
    const memberIds = [...new Set(dto.memberIds ?? [])].filter(
      (id) => id !== userId,
    );
    if (memberIds.length === 0) {
      throw new BadRequestException(MESSAGES.CHAT.GROUP_MEMBERS_REQUIRED);
    }
    if (memberIds.length >= MAX_GROUP_MEMBERS) {
      throw new BadRequestException(MESSAGES.CHAT.TOO_MANY_MEMBERS);
    }
    const found = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, memberIds), isNull(users.suspendedAt)));
    if (found.length !== memberIds.length) {
      throw new NotFoundException(MESSAGES.CHAT.USER_NOT_FOUND);
    }

    const conv = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(conversations)
        .values({
          type: 'GROUP',
          name: dto.name?.trim() || null,
          createdBy: userId,
        })
        .returning();
      await tx.insert(conversationMembers).values([
        { conversationId: created.id, userId },
        ...memberIds.map((id) => ({
          conversationId: created.id,
          userId: id,
        })),
      ]);
      return created;
    });
    return this.getConversationDetail(userId, conv.id);
  }

  /** Board members can open the automatically provisioned trip room. */
  async getOrCreateBoardConversation(userId: string, boardId: string) {
    const conversationId = await this.db.transaction(async (tx) => {
      const [board] = await tx
        .select({
          id: boards.id,
          ownerId: boards.ownerId,
        })
        .from(boards)
        .where(eq(boards.id, boardId))
        .for('update');
      if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);

      if (board.ownerId !== userId) {
        const membership = await tx.query.boardMembers.findFirst({
          columns: { userId: true },
          where: and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, userId),
          ),
        });
        if (!membership)
          throw new ForbiddenException(MESSAGES.CHAT.NOT_BOARD_MEMBER);
      }

      return addBoardChatMembers(tx, board, [userId]);
    });
    return this.getConversationDetail(userId, conversationId);
  }

  async listMessages(
    userId: string,
    conversationId: string,
    cursor?: number,
    limit = 50,
  ) {
    await this.assertMember(userId, conversationId);
    const capped = Math.min(Math.max(limit, 1), 100);
    const conditions = [eq(messages.conversationId, conversationId)];
    if (cursor) {
      conditions.push(lt(messages.id, cursor));
    }

    const rows = await this.db
      .select({ ...messageFields, pollOptions: messages.pollOptions })
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .where(and(...conditions))
      .orderBy(desc(messages.id))
      .limit(capped + 1);

    const hasMore = rows.length > capped;
    const page = hasMore ? rows.slice(0, capped) : rows;
    const polls = await this.pollStates(userId, page);
    const items = page.map(({ pollOptions, ...row }) => ({
      ...row,
      ...(pollOptions ? { poll: polls.get(row.id) } : {}),
    })) as MessagePayload[];
    items.reverse(); // oldest first
    return {
      items,
      hasMore,
      nextCursor: hasMore ? items[0].id : null,
    };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    body: string,
    clientId?: string,
    file?: Express.Multer.File,
    pollOptions?: string[],
  ) {
    if (
      typeof body !== 'string' ||
      body.length > 2000 ||
      (file && !clientId) ||
      (clientId !== undefined && !isUUID(clientId, '4'))
    ) {
      throw new BadRequestException(MESSAGES.CHAT.INVALID_MESSAGE);
    }
    if (!pollOptions) await this.assertMember(userId, conversationId);
    const trimmed = body.trim();
    if (!trimmed && !file) {
      throw new BadRequestException(MESSAGES.CHAT.EMPTY_MESSAGE);
    }
    const requestedMentionIds = parseUserMentionIds(trimmed);
    if (requestedMentionIds.length > MAX_CHAT_MENTIONS) {
      throw new BadRequestException(MESSAGES.CHAT.INVALID_MENTION);
    }
    const validated = file && (await validateImageFile(file));
    const image = validated && {
      key: `chat/${conversationId}/${userId}/${clientId}.${validated.extension}`,
      contentType: validated.contentType,
      sha256: createHash('sha256').update(validated.bytes).digest('hex'),
    };

    const { message, created, mentionedUserIds } = await this.db.transaction(
      async (tx) => {
        if (pollOptions)
          await this.requirePollConversation(userId, conversationId, tx);
        const resolved = await this.resolveUserMentions(
          tx,
          conversationId,
          trimmed,
          requestedMentionIds,
        );
        const [inserted] = await tx
          .insert(messages)
          .values({
            conversationId,
            senderId: userId,
            body: resolved.body,
            clientId,
            image,
            pollOptions,
          })
          .onConflictDoNothing({
            target: [messages.senderId, messages.clientId],
          })
          .returning();
        if (inserted) {
          if (image && validated)
            await this.images.write(
              image.key,
              validated.bytes,
              image.contentType,
            );
          await tx
            .update(conversations)
            .set({ updatedAt: new Date() })
            .where(eq(conversations.id, conversationId));
          return {
            message: inserted,
            created: true,
            mentionedUserIds: resolved.userIds,
          };
        }
        const existing =
          clientId &&
          (await tx.query.messages.findFirst({
            where: and(
              eq(messages.senderId, userId),
              eq(messages.clientId, clientId),
            ),
          }));
        if (
          !existing ||
          existing.conversationId !== conversationId ||
          existing.body !== resolved.body ||
          existing.image?.sha256 !== image?.sha256 ||
          JSON.stringify(existing.pollOptions ?? undefined) !==
            JSON.stringify(pollOptions)
        ) {
          throw new ConflictException(MESSAGES.CHAT.CLIENT_ID_CONFLICT);
        }
        return {
          message: existing,
          created: false,
          mentionedUserIds: resolved.userIds,
        };
      },
    );

    const sender = await this.db.query.users.findFirst({
      columns: { id: true, name: true, avatarUrl: true },
      where: eq(users.id, userId),
    });

    const recipients = created
      ? await this.getRecipientIds(conversationId)
      : [];
    const recipientSet = new Set(recipients);
    const mentionRecipients = created
      ? mentionedUserIds.filter(
          (recipientId) =>
            recipientId !== userId && recipientSet.has(recipientId),
        )
      : [];
    const mentionRecipientSet = new Set(mentionRecipients);
    const messageRecipients = recipients.filter(
      (recipientId) => !mentionRecipientSet.has(recipientId),
    );
    const actorName = sender?.name ?? 'Someone';
    const excerpt =
      chatMessagePreview(message.body).slice(0, 80) ||
      MESSAGES.CHAT.IMAGE_NOTIFICATION;
    const messagePreference = pollOptions ? 'polls' : 'messages';
    if (messageRecipients.length)
      this.notifications.notifyMany(messageRecipients, {
        type: 'NEW_CHAT_MESSAGE',
        preference: messagePreference,
        actorId: userId,
        targetType: 'CONVERSATION',
        targetId: conversationId,
        metadata: {
          actorName,
          excerpt,
        },
      });
    if (mentionRecipients.length)
      this.notifications.notifyMany(mentionRecipients, {
        type: 'MENTION',
        preference: 'mentions',
        actorId: userId,
        targetType: 'CONVERSATION',
        targetId: conversationId,
        metadata: { actorName, excerpt },
        push: { title: `${actorName} mentioned you`, body: excerpt },
        pushFallback: {
          title: actorName,
          body: excerpt,
          preference: messagePreference,
          data: {
            type: 'NEW_CHAT_MESSAGE',
            targetId: conversationId,
            targetType: 'CONVERSATION',
            actorId: userId,
          },
        },
      });

    const payload: MessagePayload = {
      id: message.id,
      conversationId,
      senderId: userId,
      senderName: sender?.name ?? 'Unknown',
      senderAvatarUrl: sender?.avatarUrl ?? null,
      body: message.body,
      hasImage: Boolean(message.image),
      ...(message.pollOptions
        ? {
            poll: created
              ? {
                  options: message.pollOptions.map((label) => ({
                    label,
                    votes: 0,
                  })),
                  myVote: null,
                }
              : (await this.pollStates(userId, [message])).get(message.id),
          }
        : {}),
      createdAt: message.createdAt,
    };
    return { message: payload, recipients, created };
  }

  private async resolveUserMentions(
    tx: BoardTransaction,
    conversationId: string,
    body: string,
    mentionedUserIds: string[],
  ): Promise<{ body: string; userIds: string[] }> {
    if (!mentionedUserIds.length) return { body, userIds: [] };

    const members = await tx
      .select({ userId: users.id, name: users.name })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .innerJoin(
        conversations,
        eq(conversations.id, conversationMembers.conversationId),
      )
      .leftJoin(boards, eq(boards.id, conversations.boardId))
      .where(
        and(
          this.conversationAccess(),
          eq(conversationMembers.conversationId, conversationId),
          inArray(conversationMembers.userId, mentionedUserIds),
        ),
      );
    if (members.length !== mentionedUserIds.length) {
      throw new BadRequestException(MESSAGES.CHAT.INVALID_MENTION);
    }

    const memberNames = new Map(
      members.map(({ userId, name }) => [userId.toLowerCase(), name]),
    );
    const normalizedBody = canonicalizeUserMentions(body, memberNames);
    if (normalizedBody.length > 2000) {
      throw new BadRequestException(MESSAGES.CHAT.INVALID_MENTION);
    }
    return { body: normalizedBody, userIds: mentionedUserIds };
  }

  async createPoll(userId: string, conversationId: string, draft: PollDraft) {
    if (
      new Set(draft.options.map((label) => label.toLowerCase())).size !==
      draft.options.length
    ) {
      throw new BadRequestException(MESSAGES.CHAT.POLL_INVALID);
    }
    return this.sendMessage(
      userId,
      conversationId,
      draft.question,
      draft.clientId,
      undefined,
      draft.options,
    );
  }

  async getPoll(userId: string, conversationId: string, messageId: number) {
    await this.assertMember(userId, conversationId);
    const poll = await this.requirePoll(conversationId, messageId, this.db);
    return (await this.pollStates(userId, [poll])).get(poll.id)!;
  }

  async vote(
    userId: string,
    conversationId: string,
    messageId: number,
    option: number,
  ) {
    return this.db.transaction(async (tx) => {
      await this.requirePollConversation(userId, conversationId, tx);
      const poll = await this.requirePoll(conversationId, messageId, tx);
      if (option >= poll.pollOptions.length) {
        throw new BadRequestException(MESSAGES.CHAT.POLL_OPTION_INVALID);
      }
      await tx
        .insert(chatPollVotes)
        .values({ messageId, userId, optionIndex: option })
        .onConflictDoUpdate({
          target: [chatPollVotes.messageId, chatPollVotes.userId],
          set: { optionIndex: option },
        });
      return (await this.pollStates(userId, [poll], tx)).get(poll.id)!;
    });
  }

  private async requirePollConversation(
    userId: string,
    conversationId: string,
    tx: BoardTransaction,
  ) {
    const conversation = await tx.query.conversations.findFirst({
      where: eq(conversations.id, conversationId),
    });
    if (conversation?.boardId) {
      await tx
        .select({ id: boards.id })
        .from(boards)
        .where(eq(boards.id, conversation.boardId))
        .for('share');
    }
    await this.assertMember(userId, conversationId, tx);
    if (conversation?.type === 'DIRECT')
      throw new ForbiddenException(MESSAGES.CHAT.POLLS_GROUP_ONLY);
  }

  private async requirePoll(
    conversationId: string,
    messageId: number,
    database: NodePgDatabase<typeof schema> | BoardTransaction,
  ) {
    if (!Number.isSafeInteger(messageId) || messageId < 1) {
      throw new NotFoundException(MESSAGES.CHAT.POLL_NOT_FOUND);
    }
    const message = await database.query.messages.findFirst({
      columns: { id: true, pollOptions: true },
      where: and(
        eq(messages.conversationId, conversationId),
        eq(messages.id, messageId),
      ),
    });
    if (!message?.pollOptions)
      throw new NotFoundException(MESSAGES.CHAT.POLL_NOT_FOUND);
    return { id: message.id, pollOptions: message.pollOptions };
  }

  private async pollStates(
    userId: string,
    rows: { id: number; pollOptions: string[] | null }[],
    database: NodePgDatabase<typeof schema> | BoardTransaction = this.db,
  ) {
    const polls = new Map<number, ChatPoll>();
    for (const { id, pollOptions } of rows) {
      if (pollOptions)
        polls.set(id, {
          options: pollOptions.map((label) => ({ label, votes: 0 })),
          myVote: null,
        });
    }
    if (!polls.size) return polls;
    const totals = await database
      .select({
        messageId: chatPollVotes.messageId,
        option: chatPollVotes.optionIndex,
        votes: sql<number>`count(*)::int`,
        mine: sql<boolean>`bool_or(${chatPollVotes.userId} = ${userId})`,
      })
      .from(chatPollVotes)
      .where(inArray(chatPollVotes.messageId, [...polls.keys()]))
      .groupBy(chatPollVotes.messageId, chatPollVotes.optionIndex);
    for (const { messageId, option, votes, mine } of totals) {
      const poll = polls.get(messageId);
      if (!poll?.options[option]) continue;
      poll.options[option].votes = votes;
      if (mine) poll.myVote = option;
    }
    return polls;
  }

  async openImage(userId: string, conversationId: string, messageId: number) {
    await this.assertMember(userId, conversationId);
    if (!Number.isSafeInteger(messageId) || messageId < 1) {
      throw new NotFoundException(MESSAGES.CHAT.IMAGE_NOT_FOUND);
    }
    const row = await this.db.query.messages.findFirst({
      columns: { image: true },
      where: and(
        eq(messages.conversationId, conversationId),
        eq(messages.id, messageId),
      ),
    });
    if (!row?.image) throw new NotFoundException(MESSAGES.CHAT.IMAGE_NOT_FOUND);
    return {
      stream: await this.images.open(row.image.key),
      contentType: row.image.contentType,
    };
  }

  async markRead(
    userId: string,
    conversationId: string,
    lastMessageId: number,
  ) {
    await this.assertMember(userId, conversationId);
    if (!Number.isSafeInteger(lastMessageId) || lastMessageId < 1) {
      throw new BadRequestException(MESSAGES.CHAT.INVALID_READ_POSITION);
    }
    const matchingMessage = await this.db.query.messages.findFirst({
      columns: { id: true },
      where: and(
        eq(messages.id, lastMessageId),
        eq(messages.conversationId, conversationId),
      ),
    });
    if (!matchingMessage)
      throw new BadRequestException(MESSAGES.CHAT.INVALID_READ_POSITION);
    const [updated] = await this.db
      .update(conversationMembers)
      .set({
        lastReadMessageId: sql`greatest(${conversationMembers.lastReadMessageId}, ${lastMessageId})`,
      })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .returning({ readThrough: conversationMembers.lastReadMessageId });
    return { readThrough: updated?.readThrough ?? lastMessageId };
  }

  // ── Presence ──────────────────────────────────────────────

  async setOnline(userId: string): Promise<void> {
    await this.redis
      .set(`presence:${userId}`, '1', { ex: PRESENCE_TTL_SECONDS })
      .catch(() => undefined);
  }

  async setOffline(userId: string): Promise<void> {
    await this.redis.del(`presence:${userId}`).catch(() => undefined);
  }

  async getPresence(userIds: string[]): Promise<Record<string, boolean>> {
    if (userIds.length === 0) {
      return {};
    }
    const keys = userIds.map((id) => `presence:${id}`);
    const values = (await this.redis.mget(...keys).catch(() => null)) ?? [];
    const result: Record<string, boolean> = {};
    userIds.forEach((id, i) => {
      result[id] = Boolean(values[i]);
    });
    return result;
  }

  // ── Membership helpers (used by the gateway) ──────────────

  async isMember(
    userId: string,
    conversationId: string,
    tx?: BoardTransaction,
  ): Promise<boolean> {
    if (!isUUID(conversationId)) return false;
    const [row] = await this.accessibleMemberships(tx)
      .where(
        and(
          this.conversationAccess(),
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .limit(1);
    if (!row) return false;
    if (row.type !== 'DIRECT') return true;
    const peers = await (tx ?? this.db)
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));
    const other = peers.find((peer) => peer.userId !== userId);
    if (!other) return false;
    return !(await this.blocks.blockedIds(userId)).includes(other.userId);
  }

  async getUserConversationIds(userId: string): Promise<string[]> {
    const rows = await this.accessibleMemberships().where(
      and(this.conversationAccess(), eq(conversationMembers.userId, userId)),
    );
    const directIds = rows
      .filter((row) => row.type === 'DIRECT')
      .map((row) => row.conversationId);
    if (directIds.length === 0) return rows.map((row) => row.conversationId);
    const [blockedIds, peers] = await Promise.all([
      this.blocks.blockedIds(userId),
      this.db
        .select({
          conversationId: conversationMembers.conversationId,
          userId: conversationMembers.userId,
        })
        .from(conversationMembers)
        .where(
          and(
            inArray(conversationMembers.conversationId, directIds),
            ne(conversationMembers.userId, userId),
          ),
        ),
    ]);
    const blocked = new Set(blockedIds);
    const hiddenDirectIds = new Set(
      peers
        .filter((peer) => blocked.has(peer.userId))
        .map((peer) => peer.conversationId),
    );
    return rows
      .filter(
        (row) =>
          row.type !== 'DIRECT' || !hiddenDirectIds.has(row.conversationId),
      )
      .map((row) => row.conversationId);
  }

  async getRecipientIds(conversationId: string): Promise<string[]> {
    const rows = await this.accessibleMemberships().where(
      and(
        this.conversationAccess(),
        eq(conversationMembers.conversationId, conversationId),
      ),
    );
    return rows.map((r) => r.userId);
  }

  async boardRoomId(boardId: string): Promise<string | undefined> {
    const room = await this.db.query.conversations.findFirst({
      columns: { id: true },
      where: and(
        eq(conversations.boardId, boardId),
        eq(conversations.type, 'BOARD'),
      ),
    });
    return room?.id;
  }

  private accessibleMemberships(tx?: BoardTransaction) {
    return (tx ?? this.db)
      .select({
        conversationId: conversationMembers.conversationId,
        userId: conversationMembers.userId,
        type: conversations.type,
      })
      .from(conversationMembers)
      .innerJoin(
        conversations,
        eq(conversations.id, conversationMembers.conversationId),
      )
      .leftJoin(boards, eq(boards.id, conversations.boardId));
  }

  private conversationAccess() {
    return or(
      ne(conversations.type, 'BOARD'),
      eq(boards.ownerId, conversationMembers.userId),
      sql`exists (select 1 from ${boardMembers} where ${boardMembers.boardId} = ${conversations.boardId} and ${boardMembers.userId} = ${conversationMembers.userId})`,
    );
  }

  // ── Private helpers ───────────────────────────────────────

  private async assertMember(
    userId: string,
    conversationId: string,
    tx?: BoardTransaction,
  ) {
    if (!(await this.isMember(userId, conversationId, tx))) {
      throw new ForbiddenException(MESSAGES.CHAT.NOT_A_MEMBER);
    }
  }

  private async findDirectConversation(
    db: Pick<NodePgDatabase<typeof schema>, 'select'>,
    userId: string,
    otherUserId: string,
  ) {
    const mine = db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));
    const [direct] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(
        conversationMembers,
        eq(conversationMembers.conversationId, conversations.id),
      )
      .where(
        and(
          eq(conversations.type, 'DIRECT'),
          eq(conversationMembers.userId, otherUserId),
          inArray(conversationMembers.conversationId, mine),
        ),
      )
      .orderBy(conversations.createdAt, conversations.id)
      .limit(1);
    return direct;
  }

  private async lastMessagePerConversation(convIds: string[]) {
    if (convIds.length === 0) {
      return [];
    }
    return this.db
      .selectDistinctOn([messages.conversationId], messageFields)
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .where(inArray(messages.conversationId, convIds))
      .orderBy(messages.conversationId, desc(messages.id));
  }

  private async unreadCounts(userId: string, convIds: string[]) {
    if (convIds.length === 0) {
      return [];
    }
    return this.db
      .select({
        conversationId: messages.conversationId,
        count: sql<number>`count(*)::int`,
      })
      .from(messages)
      .innerJoin(
        conversationMembers,
        and(
          eq(conversationMembers.conversationId, messages.conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .where(
        and(
          inArray(messages.conversationId, convIds),
          ne(messages.senderId, userId),
          or(
            isNull(conversationMembers.lastReadMessageId),
            gt(messages.id, conversationMembers.lastReadMessageId),
          ),
        ),
      )
      .groupBy(messages.conversationId);
  }

  private async participants(convIds: string[]) {
    if (convIds.length === 0) {
      return [];
    }
    return this.db
      .select({
        conversationId: conversationMembers.conversationId,
        userId: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .innerJoin(
        conversations,
        eq(conversations.id, conversationMembers.conversationId),
      )
      .leftJoin(boards, eq(boards.id, conversations.boardId))
      .where(
        and(
          this.conversationAccess(),
          inArray(conversationMembers.conversationId, convIds),
        ),
      );
  }
}
