import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardItems, boardNotes, boardSections, users } from '../db/schema';
import { BoardsService } from './boards.service';
import type {
  CreateBoardNoteDto,
  UpdateBoardNoteDto,
} from './dto/board-note.dto';

const MAX_NOTES_PER_BOARD = 500;

@Injectable()
export class BoardNotesService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
  ) {}

  async list(boardId: string, user: AuthUser) {
    await this.boards.requireWorkspaceMember(boardId, user);
    return this.db
      .select({
        id: boardNotes.id,
        boardId: boardNotes.boardId,
        title: boardNotes.title,
        content: boardNotes.content,
        visibility: boardNotes.visibility,
        relatedItemId: boardNotes.relatedItemId,
        sectionId: boardNotes.sectionId,
        createdBy: boardNotes.createdBy,
        createdAt: boardNotes.createdAt,
        updatedAt: boardNotes.updatedAt,
        authorName: users.name,
        authorAvatarUrl: users.avatarUrl,
        placeTitle: boardItems.title,
        dayTitle: boardSections.title,
      })
      .from(boardNotes)
      .innerJoin(users, eq(boardNotes.createdBy, users.id))
      .leftJoin(boardItems, eq(boardNotes.relatedItemId, boardItems.id))
      .leftJoin(boardSections, eq(boardNotes.sectionId, boardSections.id))
      .where(
        and(
          eq(boardNotes.boardId, boardId),
          or(
            eq(boardNotes.visibility, 'SHARED'),
            and(
              eq(boardNotes.visibility, 'PRIVATE'),
              eq(boardNotes.createdBy, user.id),
            ),
          ),
        ),
      )
      .orderBy(asc(boardNotes.visibility), desc(boardNotes.updatedAt))
      .then((rows) =>
        rows.map(({ authorName, authorAvatarUrl, ...note }) => ({
          ...note,
          author: {
            id: note.createdBy,
            name: authorName,
            avatarUrl: authorAvatarUrl,
          },
        })),
      );
  }

  async create(boardId: string, user: AuthUser, dto: CreateBoardNoteDto) {
    const title = dto.title.trim();
    const content = dto.content.trim();
    if (!title || !content) {
      throw new BadRequestException(MESSAGES.BOARDS.NOTE_INVALID);
    }
    const visibility = dto.visibility ?? 'SHARED';
    const { board } = await this.boards.requireWorkspaceMember(
      boardId,
      user,
      visibility === 'SHARED' ? 'EDITOR' : undefined,
    );
    this.boards.assertBoardEditable(board);
    await this.validateReferences(boardId, dto.relatedItemId, dto.sectionId);
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(boardNotes)
      .where(eq(boardNotes.boardId, boardId));
    if (Number(count) >= MAX_NOTES_PER_BOARD) {
      throw new ConflictException(MESSAGES.BOARDS.NOTE_LIMIT_REACHED);
    }
    const [created] = await this.db
      .insert(boardNotes)
      .values({
        boardId,
        title,
        content,
        visibility,
        relatedItemId: dto.relatedItemId ?? null,
        sectionId: dto.sectionId ?? null,
        createdBy: user.id,
      })
      .returning();
    return this.withLabels(created);
  }

  async update(
    boardId: string,
    noteId: string,
    user: AuthUser,
    dto: UpdateBoardNoteDto,
  ) {
    if (
      (dto.title !== undefined &&
        (typeof dto.title !== 'string' || !dto.title.trim())) ||
      (dto.content !== undefined &&
        (typeof dto.content !== 'string' || !dto.content.trim()))
    ) {
      throw new BadRequestException(MESSAGES.BOARDS.NOTE_INVALID);
    }
    const note = await this.requireNote(boardId, noteId, user);
    await this.requireNoteEditor(note, user);
    const nextRelatedItemId =
      dto.relatedItemId !== undefined ? dto.relatedItemId : note.relatedItemId;
    const nextSectionId =
      dto.sectionId !== undefined ? dto.sectionId : note.sectionId;
    await this.validateReferences(boardId, nextRelatedItemId, nextSectionId);
    const [updated] = await this.db
      .update(boardNotes)
      .set({
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.content !== undefined ? { content: dto.content.trim() } : {}),
        ...(dto.relatedItemId !== undefined
          ? { relatedItemId: dto.relatedItemId }
          : {}),
        ...(dto.sectionId !== undefined ? { sectionId: dto.sectionId } : {}),
        updatedAt: new Date(),
      })
      .where(eq(boardNotes.id, note.id))
      .returning();
    return this.withLabels(updated);
  }

  async delete(boardId: string, noteId: string, user: AuthUser) {
    const note = await this.requireNote(boardId, noteId, user);
    await this.requireNoteEditor(note, user);
    await this.db.delete(boardNotes).where(eq(boardNotes.id, note.id));
    return { deleted: true };
  }

  private async requireNote(boardId: string, noteId: string, user: AuthUser) {
    await this.boards.requireWorkspaceMember(boardId, user);
    const note = await this.db.query.boardNotes.findFirst({
      where: and(eq(boardNotes.id, noteId), eq(boardNotes.boardId, boardId)),
    });
    if (
      !note ||
      (note.visibility === 'PRIVATE' && note.createdBy !== user.id)
    ) {
      throw new NotFoundException(MESSAGES.BOARDS.NOTE_NOT_FOUND);
    }
    return note;
  }

  private async requireNoteEditor(
    note: typeof boardNotes.$inferSelect,
    user: AuthUser,
  ) {
    if (note.visibility === 'SHARED') {
      const { board } = await this.boards.requireWorkspaceMember(
        note.boardId,
        user,
        'EDITOR',
      );
      this.boards.assertBoardEditable(board);
      return;
    }
    const { board } = await this.boards.requireWorkspaceMember(
      note.boardId,
      user,
    );
    this.boards.assertBoardEditable(board);
    if (note.createdBy !== user.id) {
      throw new NotFoundException(MESSAGES.BOARDS.NOTE_NOT_FOUND);
    }
  }

  private async validateReferences(
    boardId: string,
    relatedItemId: string | null | undefined,
    sectionId: string | null | undefined,
  ) {
    let itemSectionId: string | null = null;
    if (relatedItemId) {
      const item = await this.db.query.boardItems.findFirst({
        columns: { id: true, sectionId: true },
        where: and(
          eq(boardItems.id, relatedItemId),
          eq(boardItems.boardId, boardId),
        ),
      });
      if (!item) {
        throw new BadRequestException(MESSAGES.BOARDS.NOTE_REFERENCE_INVALID);
      }
      itemSectionId = item.sectionId;
    }
    if (sectionId) {
      const section = await this.db.query.boardSections.findFirst({
        columns: { id: true },
        where: and(
          eq(boardSections.id, sectionId),
          eq(boardSections.boardId, boardId),
        ),
      });
      if (!section || (itemSectionId && itemSectionId !== section.id)) {
        throw new BadRequestException(MESSAGES.BOARDS.NOTE_REFERENCE_INVALID);
      }
    }
  }

  private async withLabels(note: typeof boardNotes.$inferSelect) {
    const [[author], place, day] = await Promise.all([
      this.db
        .select({ name: users.name, avatarUrl: users.avatarUrl })
        .from(users)
        .where(eq(users.id, note.createdBy))
        .limit(1),
      note.relatedItemId
        ? this.db.query.boardItems.findFirst({
            columns: { title: true },
            where: eq(boardItems.id, note.relatedItemId),
          })
        : null,
      note.sectionId
        ? this.db.query.boardSections.findFirst({
            columns: { title: true },
            where: eq(boardSections.id, note.sectionId),
          })
        : null,
    ]);
    return {
      ...note,
      placeTitle: place?.title ?? null,
      dayTitle: day?.title ?? null,
      author: {
        id: note.createdBy,
        name: author?.name ?? 'Traveler',
        avatarUrl: author?.avatarUrl ?? null,
      },
    };
  }
}
