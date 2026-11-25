import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardItems,
  comments,
  conversationMembers,
  messages,
  reactions,
  users,
} from '../db/schema';
import { MESSAGES } from '../common/messages';
import { BoardsService } from '../boards/boards.service';
import type { AuthUser } from '../auth/auth.service';
import type { ReactionTarget, ToggleReactionDto } from './dto/reaction.dto';

export interface ReactionCount {
  emoji: string;
  count: number;
}

/** What every client shows for one target. `mine` is per-viewer. */
export interface ReactionSummary {
  counts: ReactionCount[];
  mine: string[];
}

/** A person who reacted with one emoji — the "who reacted" sheet. */
export interface ReactionGroup {
  emoji: string;
  users: { id: string; name: string; avatarUrl: string | null }[];
}

/** Where to broadcast a change: a board room or a conversation room. */
export interface ReactionScope {
  boardId?: string;
  conversationId?: string;
}

export interface ToggleReactionResult extends ReactionScope {
  summary: ReactionSummary;
}

const MAX_BATCH = 50;

@Injectable()
export class ReactionsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boardsService: BoardsService,
  ) {}

  /**
   * Add a reaction, or remove it when this user already reacted with the same
   * emoji (one toggle per emoji per user). Returns the fresh summary so the
   * caller can broadcast counts and reply to the acting client.
   */
  async toggle(
    user: AuthUser,
    dto: ToggleReactionDto,
  ): Promise<ToggleReactionResult> {
    const emoji = dto.emoji.trim();
    if (!emoji || /[\p{L}\p{N}]/u.test(emoji)) {
      throw new BadRequestException(MESSAGES.REACTIONS.INVALID_EMOJI);
    }

    const scope = await this.resolveScope(
      dto.targetType,
      dto.targetId,
      user.id,
    );

    const existing = await this.db.query.reactions.findFirst({
      columns: { id: true },
      where: and(
        eq(reactions.userId, user.id),
        eq(reactions.targetType, dto.targetType),
        eq(reactions.targetId, dto.targetId),
        eq(reactions.emoji, emoji),
      ),
    });

    if (existing) {
      await this.db.delete(reactions).where(eq(reactions.id, existing.id));
    } else {
      await this.db
        .insert(reactions)
        .values({
          userId: user.id,
          targetType: dto.targetType,
          targetId: dto.targetId,
          emoji,
        })
        .onConflictDoNothing();
    }

    const summaries = await this.summaries(user.id, dto.targetType, [
      dto.targetId,
    ]);

    return {
      ...scope,
      summary: summaries[dto.targetId] ?? { counts: [], mine: [] },
    };
  }

  /** Summaries for a batch of targets (one request per visible screen). */
  async summaries(
    userId: string,
    targetType: ReactionTarget,
    targetIds: string[],
  ): Promise<Record<string, ReactionSummary>> {
    const ids = [...new Set(targetIds.filter(Boolean))].slice(0, MAX_BATCH);
    if (ids.length === 0) {
      throw new BadRequestException(MESSAGES.REACTIONS.INVALID_TARGET_IDS);
    }

    const result: Record<string, ReactionSummary> = {};
    for (const id of ids) result[id] = { counts: [], mine: [] };

    const grouped = await this.db
      .select({
        targetId: reactions.targetId,
        emoji: reactions.emoji,
        count: sql<number>`count(*)::int`,
      })
      .from(reactions)
      .where(
        and(
          eq(reactions.targetType, targetType),
          inArray(reactions.targetId, ids),
        ),
      )
      .groupBy(reactions.targetId, reactions.emoji);

    for (const row of grouped) {
      result[row.targetId]?.counts.push({
        emoji: row.emoji,
        count: Number(row.count),
      });
    }
    for (const summary of Object.values(result)) {
      summary.counts.sort((a, b) => b.count - a.count);
    }

    const mine = await this.db
      .select({ targetId: reactions.targetId, emoji: reactions.emoji })
      .from(reactions)
      .where(
        and(
          eq(reactions.userId, userId),
          eq(reactions.targetType, targetType),
          inArray(reactions.targetId, ids),
        ),
      );
    for (const row of mine) {
      result[row.targetId]?.mine.push(row.emoji);
    }

    return result;
  }

  /**
   * Everyone who reacted to one target, grouped by emoji. Same access check as
   * the counts — a reactor list never widens visibility of a private board.
   */
  async reactors(
    userId: string,
    targetType: ReactionTarget,
    targetId: string,
  ): Promise<{ groups: ReactionGroup[] }> {
    await this.resolveScope(targetType, targetId, userId);

    const rows = await this.db
      .select({
        emoji: reactions.emoji,
        id: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(reactions)
      .innerJoin(users, eq(users.id, reactions.userId))
      .where(
        and(
          eq(reactions.targetType, targetType),
          eq(reactions.targetId, targetId),
        ),
      )
      .orderBy(reactions.emoji, reactions.createdAt);

    const byEmoji = new Map<string, ReactionGroup>();
    for (const row of rows) {
      const group = byEmoji.get(row.emoji) ?? { emoji: row.emoji, users: [] };
      group.users.push({
        id: row.id,
        name: row.name,
        avatarUrl: row.avatarUrl,
      });
      byEmoji.set(row.emoji, group);
    }
    return {
      groups: [...byEmoji.values()].sort(
        (a, b) => b.users.length - a.users.length,
      ),
    };
  }

  /**
   * Resolve a target to its board/conversation and check the viewer may see it.
   * Reactions never widen access: the same canView / membership rules that
   * guard the target guard its reactions (AGENTS.md §2.4).
   */
  private async resolveScope(
    targetType: ReactionTarget,
    targetId: string,
    userId: string,
  ): Promise<ReactionScope> {
    if (targetType === 'MESSAGE') {
      // Message ids are a bigint identity, so validate before querying.
      const messageId = Number(targetId);
      if (!Number.isSafeInteger(messageId)) {
        throw new NotFoundException(MESSAGES.REACTIONS.TARGET_NOT_FOUND);
      }
      const message = await this.db.query.messages.findFirst({
        columns: { conversationId: true },
        where: eq(messages.id, messageId),
      });
      if (!message) {
        throw new NotFoundException(MESSAGES.REACTIONS.TARGET_NOT_FOUND);
      }
      const member = await this.db.query.conversationMembers.findFirst({
        columns: { conversationId: true },
        where: and(
          eq(conversationMembers.conversationId, message.conversationId),
          eq(conversationMembers.userId, userId),
        ),
      });
      if (!member) {
        throw new ForbiddenException(MESSAGES.REACTIONS.NO_ACCESS);
      }
      return { conversationId: message.conversationId };
    }

    let boardId: string | null = null;
    if (targetType === 'BOARD') {
      boardId = targetId;
    } else if (targetType === 'ITEM') {
      const item = await this.db.query.boardItems.findFirst({
        columns: { boardId: true },
        where: eq(boardItems.id, targetId),
      });
      boardId = item?.boardId ?? null;
    } else {
      const comment = await this.db.query.comments.findFirst({
        columns: { boardId: true },
        where: eq(comments.id, targetId),
      });
      boardId = comment?.boardId ?? null;
    }

    if (!boardId) {
      throw new NotFoundException(MESSAGES.REACTIONS.TARGET_NOT_FOUND);
    }
    const visible = await this.boardsService.canView(boardId, userId);
    if (!visible) {
      throw new ForbiddenException(MESSAGES.REACTIONS.NO_ACCESS);
    }
    return { boardId };
  }
}
