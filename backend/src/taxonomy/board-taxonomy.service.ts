import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, ne } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardCategories } from '../db/schema';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { MESSAGES } from '../common/messages';
import type {
  CreateBoardCategoryDto,
  UpdateBoardCategoryDto,
} from './dto/board-category.dto';

/**
 * Board/trip taxonomy: the admin-curated set of trip themes (city break,
 * beach, road trip…) that boards can reference and the explore feed can
 * filter by.
 *
 * Writes bump the shared explore feed version so cached feeds and their
 * category filters miss naturally (AGENTS §6). `boards.category_id` uses
 * `ON DELETE SET NULL`, so deleting a term never deletes boards.
 */
@Injectable()
export class BoardTaxonomyService {
  private readonly logger = new Logger(BoardTaxonomyService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  /** Active terms only — the public list every client can read. */
  listPublic() {
    return this.db.query.boardCategories.findMany({
      where: eq(boardCategories.active, true),
      orderBy: [asc(boardCategories.displayOrder), asc(boardCategories.name)],
    });
  }

  /** Full taxonomy for staff, including hidden terms. */
  listAll() {
    return this.db.query.boardCategories.findMany({
      orderBy: [asc(boardCategories.displayOrder), asc(boardCategories.name)],
    });
  }

  async create(dto: CreateBoardCategoryDto, actorId: string) {
    await this.assertSlugAvailable(dto.slug);
    const [created] = await this.db
      .insert(boardCategories)
      .values({
        name: dto.name,
        slug: dto.slug,
        description: dto.description ?? null,
        icon: dto.icon ?? null,
        color: dto.color ?? null,
        displayOrder: dto.displayOrder ?? 0,
        active: dto.active ?? true,
      })
      .returning();
    await this.afterWrite('board-category.created', actorId, created.id);
    return created;
  }

  async update(id: string, dto: UpdateBoardCategoryDto, actorId: string) {
    const existing = await this.db.query.boardCategories.findFirst({
      where: eq(boardCategories.id, id),
    });
    if (!existing) {
      throw new NotFoundException(MESSAGES.BOARD_TAXONOMY.NOT_FOUND);
    }
    if (dto.slug && dto.slug !== existing.slug) {
      await this.assertSlugAvailable(dto.slug, id);
    }

    const [updated] = await this.db
      .update(boardCategories)
      .set({
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.displayOrder !== undefined
          ? { displayOrder: dto.displayOrder }
          : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      })
      .where(eq(boardCategories.id, id))
      .returning();
    await this.afterWrite('board-category.updated', actorId, id);
    return updated;
  }

  async remove(id: string, actorId: string) {
    const [deleted] = await this.db
      .delete(boardCategories)
      .where(eq(boardCategories.id, id))
      .returning({ id: boardCategories.id });
    if (!deleted) {
      throw new NotFoundException(MESSAGES.BOARD_TAXONOMY.NOT_FOUND);
    }
    await this.afterWrite('board-category.removed', actorId, id);
    return { deleted: true };
  }

  private async assertSlugAvailable(slug: string, exceptId?: string) {
    const clash = await this.db.query.boardCategories.findFirst({
      columns: { id: true },
      where: exceptId
        ? and(eq(boardCategories.slug, slug), ne(boardCategories.id, exceptId))
        : eq(boardCategories.slug, slug),
    });
    if (clash) {
      throw new ConflictException(MESSAGES.BOARD_TAXONOMY.SLUG_EXISTS);
    }
  }

  private async afterWrite(action: string, actorId: string, targetId: string) {
    this.logger.log({ action, actorId, targetId });
    await this.redis.incr('v:feed:explore').catch(() => undefined);
  }
}
