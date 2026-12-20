import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import type { ExperiencePlaceSnapshot } from '../db/schema';
import * as schema from '../db/schema';
import { CatalogClient } from '../places/catalog-client.service';
import { CloudinaryService } from '../uploads/cloudinary.service';
import {
  MAX_IMAGE_BYTES,
  stripImageMetadata,
  validateImageFile,
} from '../uploads/image-file';
import type {
  CreateExperienceDto,
  ExperienceFeedQueryDto,
  UpdateExperienceDto,
} from './dto/experiences.dto';

const { experiences, experienceMedia, users, follows, userBlocks } = schema;

const PRIVATE_EXPERIENCE_DIR =
  process.env.EXPERIENCE_MEDIA_DIR ??
  join(process.cwd(), 'private-experiences');
const FORMAT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MIME_BY_FORMAT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

type ExperienceRow = typeof experiences.$inferSelect;
type MediaRow = typeof experienceMedia.$inferSelect;

function encodeCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString(
    'base64url',
  );
}

function decodeCursor(cursor: string) {
  try {
    const [date, id] = Buffer.from(cursor, 'base64url')
      .toString('utf8')
      .split('|');
    const createdAt = new Date(date);
    if (
      Number.isNaN(createdAt.getTime()) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new Error('invalid cursor');
    }
    return { createdAt, id };
  } catch {
    throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_CURSOR);
  }
}

function catalogSnapshot(
  value: unknown,
  placeId: string,
): ExperiencePlaceSnapshot {
  if (!value || typeof value !== 'object') {
    throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_PLACE);
  }
  const place = value as Record<string, unknown>;
  const city = place.city as Record<string, unknown> | undefined;
  const region = place.region as Record<string, unknown> | undefined;
  const category = place.category as Record<string, unknown> | undefined;
  if (
    typeof place.id !== 'string' ||
    place.id !== placeId ||
    typeof place.name !== 'string' ||
    typeof city?.name !== 'string'
  ) {
    throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_PLACE);
  }
  const locality = [
    city.name,
    typeof region?.name === 'string' ? region.name : null,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    placeId,
    name: place.name,
    locality,
    imageUrl:
      typeof place.primaryImageUrl === 'string' ? place.primaryImageUrl : null,
    category: typeof category?.name === 'string' ? category.name : null,
    attribution: null,
  };
}

@Injectable()
export class ExperiencesService {
  constructor(
    @Inject(PG_CONNECTION)
    private readonly db: NodePgDatabase<typeof schema>,
    private readonly catalog: CatalogClient,
    private readonly cloudinary: CloudinaryService,
  ) {}

  private mediaUrl(id: string) {
    return `/experiences/media/${id}`;
  }

  private async viewerGraph(viewerId?: string) {
    if (!viewerId) {
      return { blocked: new Set<string>(), following: new Set<string>() };
    }
    const [blocks, following] = await Promise.all([
      this.db
        .select({
          blockerId: userBlocks.blockerId,
          blockedUserId: userBlocks.blockedUserId,
        })
        .from(userBlocks)
        .where(
          or(
            eq(userBlocks.blockerId, viewerId),
            eq(userBlocks.blockedUserId, viewerId),
          ),
        ),
      this.db
        .select({ targetId: follows.targetId })
        .from(follows)
        .where(
          and(eq(follows.followerId, viewerId), eq(follows.targetType, 'USER')),
        ),
    ]);
    return {
      blocked: new Set(
        blocks.map((row) =>
          row.blockerId === viewerId ? row.blockedUserId : row.blockerId,
        ),
      ),
      following: new Set(following.map((row) => row.targetId)),
    };
  }

  private canView(
    row: {
      authorId: string;
      audience: 'PUBLIC' | 'FOLLOWERS';
      status: 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
      authorPrivateProfile: boolean;
    },
    viewerId: string | undefined,
    graph: { blocked: Set<string>; following: Set<string> },
  ) {
    if (row.status !== 'PUBLISHED') return false;
    if (viewerId && row.authorId === viewerId) return true;
    if (!viewerId)
      return row.audience === 'PUBLIC' && !row.authorPrivateProfile;
    if (graph.blocked.has(row.authorId)) return false;
    if (row.authorPrivateProfile && !graph.following.has(row.authorId))
      return false;
    if (row.audience === 'FOLLOWERS' && !graph.following.has(row.authorId))
      return false;
    return true;
  }

  private async responseRows(rows: ExperienceRow[], viewerId?: string) {
    if (rows.length === 0) return [];
    const authorIds = [...new Set(rows.map((row) => row.authorId))];
    const ids = rows.map((row) => row.id);
    const [authors, media] = await Promise.all([
      this.db
        .select({
          id: users.id,
          name: users.name,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(inArray(users.id, authorIds)),
      this.db
        .select()
        .from(experienceMedia)
        .where(inArray(experienceMedia.experienceId, ids))
        .orderBy(experienceMedia.position, experienceMedia.createdAt),
    ]);
    const authorMap = new Map(authors.map((author) => [author.id, author]));
    const mediaMap = new Map<string, MediaRow[]>();
    for (const item of media) {
      if (!item.experienceId) continue;
      const list = mediaMap.get(item.experienceId) ?? [];
      list.push(item);
      mediaMap.set(item.experienceId, list);
    }
    return rows.map((row) => {
      const author = authorMap.get(row.authorId);
      return {
        id: row.id,
        authorId: row.authorId,
        author: {
          id: author?.id ?? row.authorId,
          name: author?.name ?? 'Traveler',
          avatarUrl: author?.avatarUrl ?? null,
        },
        place: row.place,
        caption: row.caption,
        highlights: row.highlights ?? [],
        audience: row.audience,
        status: row.status,
        isOwner: viewerId === row.authorId,
        media: (mediaMap.get(row.id) ?? []).map((item) => ({
          id: item.id,
          url: this.mediaUrl(item.id),
          mimeType: item.mimeType,
          position: item.position,
        })),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  async feed(viewerId: string | undefined, query: ExperienceFeedQueryDto) {
    const limit = query.limit ?? 12;
    let cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const graph = await this.viewerGraph(viewerId);
    const visible: (ExperienceRow & { authorPrivateProfile: boolean })[] = [];
    const batchSize = 25;

    while (visible.length <= limit) {
      const conditions = [
        eq(experiences.status, 'PUBLISHED'),
        ...(query.authorId ? [eq(experiences.authorId, query.authorId)] : []),
        ...(cursor
          ? [
              or(
                lt(experiences.createdAt, cursor.createdAt),
                and(
                  eq(experiences.createdAt, cursor.createdAt),
                  lt(experiences.id, cursor.id),
                ),
              )!,
            ]
          : []),
      ];
      const rows = await this.db
        .select({
          experience: experiences,
          authorPrivateProfile: users.privateProfile,
        })
        .from(experiences)
        .innerJoin(users, eq(users.id, experiences.authorId))
        .where(and(...conditions))
        .orderBy(desc(experiences.createdAt), desc(experiences.id))
        .limit(batchSize);
      if (rows.length === 0) break;
      for (const { experience, authorPrivateProfile } of rows) {
        const row = { ...experience, authorPrivateProfile };
        if (
          this.canView(
            {
              authorId: row.authorId,
              audience: row.audience,
              status: row.status,
              authorPrivateProfile,
            },
            viewerId,
            graph,
          )
        ) {
          visible.push(row);
        }
        if (visible.length > limit) break;
      }
      if (rows.length < batchSize || visible.length > limit) break;
      const last = rows[rows.length - 1].experience;
      cursor = { createdAt: last.createdAt, id: last.id };
    }

    const pageRows = visible.slice(0, limit);
    const items = await this.responseRows(pageRows, viewerId);
    return {
      items,
      nextCursor:
        visible.length > limit && pageRows.length > 0
          ? encodeCursor(pageRows[pageRows.length - 1])
          : null,
    };
  }

  async findOne(viewerId: string | undefined, id: string) {
    const [row] = await this.db
      .select({
        experience: experiences,
        authorPrivateProfile: users.privateProfile,
      })
      .from(experiences)
      .innerJoin(users, eq(users.id, experiences.authorId))
      .where(eq(experiences.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    const graph = await this.viewerGraph(viewerId);
    if (
      !this.canView(
        {
          authorId: row.experience.authorId,
          audience: row.experience.audience,
          status: row.experience.status,
          authorPrivateProfile: row.authorPrivateProfile,
        },
        viewerId,
        graph,
      )
    ) {
      throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    }
    return (await this.responseRows([row.experience], viewerId))[0];
  }

  async uploadMedia(user: AuthUser, file?: Express.Multer.File) {
    const { bytes, contentType } = await validateImageFile(file);
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException(MESSAGES.UPLOADS.TOO_LARGE);
    }
    const clean = stripImageMetadata(bytes, contentType);
    const extension = FORMAT_BY_MIME[contentType];
    let url: string;
    let storageKey: string;
    if (this.cloudinary.enabled) {
      const publicId = `experiences/${randomUUID()}`;
      try {
        await this.cloudinary.uploadPrivate(clean, publicId);
      } catch {
        throw new ServiceUnavailableException(
          MESSAGES.UPLOADS.UPLOAD_UNAVAILABLE,
        );
      }
      url = '';
      storageKey = publicId;
    } else {
      await mkdir(PRIVATE_EXPERIENCE_DIR, { recursive: true });
      const filename = `${randomUUID()}.${extension}`;
      await writeFile(join(PRIVATE_EXPERIENCE_DIR, filename), clean, {
        flag: 'wx',
      });
      url = '';
      storageKey = filename;
    }
    const [media] = await this.db
      .insert(experienceMedia)
      .values({
        ownerId: user.id,
        url,
        storageKey,
        mimeType: contentType,
        sizeBytes: clean.length,
      })
      .returning();
    return {
      id: media.id,
      url: this.mediaUrl(media.id),
      mimeType: media.mimeType,
      sizeBytes: media.sizeBytes,
    };
  }

  async openMedia(viewerId: string | undefined, mediaId: string) {
    const [media] = await this.db
      .select()
      .from(experienceMedia)
      .where(eq(experienceMedia.id, mediaId))
      .limit(1);
    if (!media) throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    if (!media.experienceId) {
      if (media.ownerId !== viewerId)
        throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    } else {
      const [row] = await this.db
        .select({
          experience: experiences,
          authorPrivateProfile: users.privateProfile,
        })
        .from(experiences)
        .innerJoin(users, eq(users.id, experiences.authorId))
        .where(eq(experiences.id, media.experienceId))
        .limit(1);
      if (!row) throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
      const graph = await this.viewerGraph(viewerId);
      if (
        !this.canView(
          {
            authorId: row.experience.authorId,
            audience: row.experience.audience,
            status: row.experience.status,
            authorPrivateProfile: row.authorPrivateProfile,
          },
          viewerId,
          graph,
        )
      ) {
        throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
      }
    }
    const bytes = await this.readMedia(media);
    return { bytes, contentType: media.mimeType };
  }

  private async readMedia(media: MediaRow): Promise<Buffer> {
    if (media.storageKey && media.storageKey.includes('/')) {
      const format =
        FORMAT_BY_MIME[media.mimeType] ?? media.mimeType.split('/')[1] ?? 'jpg';
      try {
        const bytes = await this.cloudinary.downloadPrivate(
          media.storageKey,
          format,
        );
        if (!bytes) throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
        return bytes;
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        throw new ServiceUnavailableException(
          MESSAGES.UPLOADS.UPLOAD_UNAVAILABLE,
        );
      }
    }
    try {
      return await readFile(
        join(PRIVATE_EXPERIENCE_DIR, media.storageKey ?? ''),
      );
    } catch {
      throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    }
  }

  private async removeStoredMedia(media: MediaRow[]) {
    await Promise.all(
      media.map(async (item) => {
        if (!item.storageKey) return;
        try {
          if (item.storageKey.includes('/')) {
            await this.cloudinary.destroyPrivate(item.storageKey);
          } else {
            await unlink(join(PRIVATE_EXPERIENCE_DIR, item.storageKey));
          }
        } catch {
          // Cleanup is best-effort; the database row is already gone.
        }
      }),
    );
  }

  async create(user: AuthUser, dto: CreateExperienceDto) {
    const [existing] = await this.db
      .select()
      .from(experiences)
      .where(
        and(
          eq(experiences.authorId, user.id),
          eq(experiences.idempotencyKey, dto.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) {
      const [response] = await this.responseRows([existing], user.id);
      return response;
    }

    const caption = (dto.caption ?? '').trim();
    const mediaIds = dto.mediaIds ?? [];
    if (!caption && mediaIds.length === 0) {
      throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_CONTENT);
    }
    if (mediaIds.length > 6) {
      throw new BadRequestException(MESSAGES.EXPERIENCES.TOO_MANY_MEDIA);
    }

    let snapshot: ExperiencePlaceSnapshot;
    try {
      const details = await this.catalog.get(`/places/${dto.placeId}`);
      snapshot = catalogSnapshot(details, dto.placeId);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      if (error instanceof NotFoundException) {
        throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_PLACE);
      }
      throw new ServiceUnavailableException(
        MESSAGES.EXPERIENCES.PLACE_UNAVAILABLE,
      );
    }

    const experience = await this.db.transaction(async (tx) => {
      let owned: MediaRow[] = [];
      if (mediaIds.length > 0) {
        owned = await tx
          .select()
          .from(experienceMedia)
          .where(
            and(
              inArray(experienceMedia.id, mediaIds),
              eq(experienceMedia.ownerId, user.id),
              isNull(experienceMedia.experienceId),
            ),
          )
          .for('update');
        if (owned.length !== mediaIds.length) {
          throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_MEDIA);
        }
      }
      const [created] = await tx
        .insert(experiences)
        .values({
          authorId: user.id,
          placeId: snapshot.placeId,
          placeSource: 'catalog',
          place: snapshot,
          caption,
          highlights: dto.highlights ?? [],
          audience: dto.audience,
          idempotencyKey: dto.idempotencyKey,
        })
        .returning();
      for (let index = 0; index < mediaIds.length; index += 1) {
        await tx
          .update(experienceMedia)
          .set({ experienceId: created.id, position: index })
          .where(eq(experienceMedia.id, mediaIds[index]));
      }
      return created;
    });
    const [response] = await this.responseRows([experience], user.id);
    return response;
  }

  async update(user: AuthUser, id: string, dto: UpdateExperienceDto) {
    const [row] = await this.db
      .select()
      .from(experiences)
      .where(eq(experiences.id, id))
      .limit(1);
    if (!row || row.status === 'REMOVED') {
      throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    }
    if (row.authorId !== user.id) {
      throw new ForbiddenException(MESSAGES.EXPERIENCES.FORBIDDEN);
    }
    const caption =
      dto.caption !== undefined ? dto.caption.trim() : row.caption;
    if (caption.length > 1200) {
      throw new BadRequestException(MESSAGES.EXPERIENCES.CAPTION_TOO_LONG);
    }
    if (!caption) {
      const [media] = await this.db
        .select({ id: experienceMedia.id })
        .from(experienceMedia)
        .where(eq(experienceMedia.experienceId, id))
        .limit(1);
      if (!media) {
        throw new BadRequestException(MESSAGES.EXPERIENCES.INVALID_CONTENT);
      }
    }
    const [updated] = await this.db
      .update(experiences)
      .set({
        caption,
        ...(dto.highlights !== undefined ? { highlights: dto.highlights } : {}),
        ...(dto.audience ? { audience: dto.audience } : {}),
        updatedAt: new Date(),
      })
      .where(eq(experiences.id, id))
      .returning();
    const [response] = await this.responseRows([updated], user.id);
    return response;
  }

  async remove(user: AuthUser, id: string) {
    const [row] = await this.db
      .select()
      .from(experiences)
      .where(eq(experiences.id, id))
      .limit(1);
    if (!row || row.status === 'REMOVED') {
      throw new NotFoundException(MESSAGES.EXPERIENCES.NOT_FOUND);
    }
    if (row.authorId !== user.id) {
      throw new ForbiddenException(MESSAGES.EXPERIENCES.FORBIDDEN);
    }
    const media = await this.db
      .select()
      .from(experienceMedia)
      .where(eq(experienceMedia.experienceId, id));
    await this.db.delete(experiences).where(eq(experiences.id, id));
    await this.removeStoredMedia(media);
    return { deleted: true };
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanupAbandonedUploads() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const stale = await this.db
      .select()
      .from(experienceMedia)
      .where(
        and(
          isNull(experienceMedia.experienceId),
          lt(experienceMedia.createdAt, cutoff),
        ),
      )
      .limit(100);
    if (stale.length === 0) return;
    await this.db.delete(experienceMedia).where(
      inArray(
        experienceMedia.id,
        stale.map((item) => item.id),
      ),
    );
    await this.removeStoredMedia(stale);
  }
}

export const EXPERIENCE_MEDIA_DIRECTORY = PRIVATE_EXPERIENCE_DIR;
export const EXPERIENCE_MEDIA_MIME = MIME_BY_FORMAT;
