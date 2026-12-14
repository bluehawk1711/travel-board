import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardChecklistGroups,
  boardChecklistTasks,
  boardMembers,
} from '../db/schema';
import { buildChecklistTemplate } from '../../../shared/checklist-templates';
import { PushService } from '../push/push.service';
import { BoardsService } from './boards.service';
import type {
  ApplyChecklistTemplateDto,
  CreateChecklistGroupDto,
  CreateChecklistTaskDto,
  UpdateChecklistGroupDto,
  UpdateChecklistTaskDto,
} from './dto/checklist.dto';

const MAX_GROUPS_PER_BOARD = 30;
const MAX_TASKS_PER_GROUP = 200;

type ChecklistGroup = typeof boardChecklistGroups.$inferSelect;

@Injectable()
export class BoardChecklistsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
    private readonly push: PushService,
  ) {}

  async list(boardId: string, user: AuthUser) {
    await this.boards.requireWorkspaceMember(boardId, user);
    const visibleGroups = await this.db.query.boardChecklistGroups.findMany({
      where: and(
        eq(boardChecklistGroups.boardId, boardId),
        or(
          eq(boardChecklistGroups.visibility, 'SHARED'),
          eq(boardChecklistGroups.createdBy, user.id),
        ),
      ),
      orderBy: [
        asc(boardChecklistGroups.position),
        asc(boardChecklistGroups.createdAt),
      ],
    });
    const groups = visibleGroups.filter(
      (group) => group.visibility === 'SHARED' || group.createdBy === user.id,
    );
    groups.sort((left, right) => {
      if (left.visibility !== right.visibility) {
        return left.visibility === 'SHARED' ? -1 : 1;
      }
      return left.position - right.position;
    });
    if (groups.length === 0) return [];

    const tasks = await this.db.query.boardChecklistTasks.findMany({
      where: inArray(
        boardChecklistTasks.groupId,
        groups.map(({ id }) => id),
      ),
      orderBy: [
        asc(boardChecklistTasks.position),
        asc(boardChecklistTasks.createdAt),
      ],
    });
    const tasksByGroup = new Map<string, typeof tasks>();
    for (const task of tasks) {
      const groupTasks = tasksByGroup.get(task.groupId) ?? [];
      groupTasks.push(task);
      tasksByGroup.set(task.groupId, groupTasks);
    }
    return groups.map((group) => ({
      ...group,
      tasks: tasksByGroup.get(group.id) ?? [],
    }));
  }

  async createGroup(
    boardId: string,
    user: AuthUser,
    dto: CreateChecklistGroupDto,
  ) {
    const visibility = dto.visibility ?? 'SHARED';
    const { board } = await this.boards.requireWorkspaceMember(
      boardId,
      user,
      visibility === 'SHARED' ? 'EDITOR' : undefined,
    );
    this.boards.assertBoardEditable(board);
    const currentGroups = await this.db.query.boardChecklistGroups.findMany({
      columns: { id: true, visibility: true, createdBy: true },
      where: eq(boardChecklistGroups.boardId, boardId),
    });
    const sameScope = currentGroups.filter((group) =>
      visibility === 'SHARED'
        ? group.visibility === 'SHARED'
        : group.visibility === 'PRIVATE' && group.createdBy === user.id,
    );
    if (sameScope.length >= MAX_GROUPS_PER_BOARD) {
      throw new ConflictException(MESSAGES.BOARDS.CHECKLIST_LIMIT_REACHED);
    }
    const [group] = await this.db
      .insert(boardChecklistGroups)
      .values({
        boardId,
        title: dto.title.trim(),
        visibility,
        createdBy: user.id,
        position: sameScope.length,
      })
      .returning();
    return { ...group, tasks: [] };
  }

  /**
   * Apply the optional starter checklist for the board's experience type.
   * Existing shared lists are never duplicated, so the action is idempotent
   * and safe to retry after a partial client failure.
   */
  async applyTemplate(
    boardId: string,
    user: AuthUser,
    dto: ApplyChecklistTemplateDto,
  ) {
    const { board } = await this.boards.requireWorkspaceMember(
      boardId,
      user,
      'EDITOR',
    );
    this.boards.assertBoardEditable(board);

    const template = buildChecklistTemplate(
      board.experienceType,
      board.activityPreferences,
    );
    const requested = dto.groupKeys ? new Set(dto.groupKeys) : null;
    const selected = template.filter(
      (group) => !requested || requested.has(group.key),
    );
    if (selected.length === 0) {
      throw new BadRequestException(MESSAGES.BOARDS.CHECKLIST_TEMPLATE_EMPTY);
    }

    const existing = await this.db.query.boardChecklistGroups.findMany({
      columns: { title: true },
      where: and(
        eq(boardChecklistGroups.boardId, boardId),
        eq(boardChecklistGroups.visibility, 'SHARED'),
      ),
    });
    const existingTitles = new Set(existing.map((group) => group.title));
    const missing = selected.filter(
      (group) => !existingTitles.has(group.title),
    );
    if (missing.length === 0) return this.list(boardId, user);

    const slots = MAX_GROUPS_PER_BOARD - existing.length;
    if (missing.length > slots) {
      throw new ConflictException(
        MESSAGES.BOARDS.CHECKLIST_TEMPLATE_GROUP_LIMIT,
      );
    }

    await this.db.transaction(async (tx) => {
      for (const [index, templateGroup] of missing.entries()) {
        const [group] = await tx
          .insert(boardChecklistGroups)
          .values({
            boardId,
            title: templateGroup.title,
            visibility: 'SHARED',
            createdBy: user.id,
            position: existing.length + index,
          })
          .returning({ id: boardChecklistGroups.id });
        if (templateGroup.tasks.length > 0) {
          await tx.insert(boardChecklistTasks).values(
            templateGroup.tasks.map((task, position) => ({
              groupId: group.id,
              title: task.title,
              priority: task.priority ?? 'NORMAL',
              position,
              createdBy: user.id,
            })),
          );
        }
      }
    });
    return this.list(boardId, user);
  }

  async updateGroup(
    boardId: string,
    groupId: string,
    user: AuthUser,
    dto: UpdateChecklistGroupDto,
  ) {
    const group = await this.requireGroup(boardId, groupId, user);
    await this.requireGroupEditor(group, user);
    const [updated] = await this.db
      .update(boardChecklistGroups)
      .set({ title: dto.title.trim(), updatedAt: new Date() })
      .where(eq(boardChecklistGroups.id, group.id))
      .returning();
    return updated;
  }

  async deleteGroup(boardId: string, groupId: string, user: AuthUser) {
    const group = await this.requireGroup(boardId, groupId, user);
    await this.requireGroupEditor(group, user);
    await this.db
      .delete(boardChecklistGroups)
      .where(eq(boardChecklistGroups.id, group.id));
    return { deleted: true };
  }

  async reorderGroups(
    boardId: string,
    user: AuthUser,
    orderedGroupIds: string[],
  ) {
    await this.boards.requireWorkspaceMember(boardId, user, 'EDITOR');
    const groups = await this.db.query.boardChecklistGroups.findMany({
      columns: { id: true },
      where: and(
        eq(boardChecklistGroups.boardId, boardId),
        eq(boardChecklistGroups.visibility, 'SHARED'),
      ),
    });
    this.assertExactOrder(
      groups.map(({ id }) => id),
      orderedGroupIds,
      MESSAGES.BOARDS.CHECKLIST_GROUP_ORDER_INVALID,
    );
    await this.db.transaction(async (tx) => {
      for (const [position, id] of orderedGroupIds.entries()) {
        await tx
          .update(boardChecklistGroups)
          .set({ position, updatedAt: new Date() })
          .where(eq(boardChecklistGroups.id, id));
      }
    });
    return this.list(boardId, user);
  }

  async createTask(
    boardId: string,
    groupId: string,
    user: AuthUser,
    dto: CreateChecklistTaskDto,
  ) {
    const group = await this.requireGroup(boardId, groupId, user);
    await this.requireGroupEditor(group, user);
    if (
      group.visibility === 'PRIVATE' &&
      dto.assignedTo != null &&
      dto.assignedTo !== group.createdBy
    ) {
      throw new BadRequestException(MESSAGES.BOARDS.CHECKLIST_MEMBER_INVALID);
    }
    await this.validateAssignee(boardId, user, dto.assignedTo);
    const existing = await this.db.query.boardChecklistTasks.findMany({
      columns: { id: true },
      where: eq(boardChecklistTasks.groupId, group.id),
    });
    if (existing.length >= MAX_TASKS_PER_GROUP) {
      throw new ConflictException(MESSAGES.BOARDS.CHECKLIST_LIMIT_REACHED);
    }
    const [task] = await this.db
      .insert(boardChecklistTasks)
      .values({
        groupId: group.id,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        assignedTo: dto.assignedTo ?? null,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        priority: dto.priority ?? 'NORMAL',
        position: existing.length,
        createdBy: user.id,
      })
      .returning();
    this.notifyAssignee(boardId, user.id, task.assignedTo, task.title);
    return task;
  }

  async updateTask(
    boardId: string,
    taskId: string,
    user: AuthUser,
    dto: UpdateChecklistTaskDto,
  ) {
    const task = await this.db.query.boardChecklistTasks.findFirst({
      where: eq(boardChecklistTasks.id, taskId),
    });
    if (!task)
      throw new NotFoundException(MESSAGES.BOARDS.CHECKLIST_TASK_NOT_FOUND);
    const group = await this.requireGroup(boardId, task.groupId, user);
    const keys = Object.keys(dto);
    const completionOnly = keys.length === 1 && keys[0] === 'completed';
    if (
      completionOnly &&
      group.visibility === 'SHARED' &&
      task.assignedTo === user.id
    ) {
      const { board } = await this.boards.requireWorkspaceMember(boardId, user);
      this.boards.assertBoardEditable(board);
    } else {
      await this.requireGroupEditor(group, user);
    }
    if (dto.assignedTo !== undefined) {
      if (
        group.visibility === 'PRIVATE' &&
        dto.assignedTo != null &&
        dto.assignedTo !== group.createdBy
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.CHECKLIST_MEMBER_INVALID);
      }
      await this.validateAssignee(boardId, user, dto.assignedTo);
    }
    const completed = dto.completed ?? task.completed;
    const [updated] = await this.db
      .update(boardChecklistTasks)
      .set({
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.assignedTo !== undefined ? { assignedTo: dto.assignedTo } : {}),
        ...(dto.dueAt !== undefined
          ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null }
          : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.completed !== undefined
          ? {
              completed,
              completedAt: completed ? new Date() : null,
              completedBy: completed ? user.id : null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(boardChecklistTasks.id, task.id))
      .returning();
    if (dto.assignedTo !== undefined && dto.assignedTo !== task.assignedTo) {
      this.notifyAssignee(boardId, user.id, updated.assignedTo, updated.title);
    }
    return updated;
  }

  async deleteTask(boardId: string, taskId: string, user: AuthUser) {
    const task = await this.db.query.boardChecklistTasks.findFirst({
      where: eq(boardChecklistTasks.id, taskId),
    });
    if (!task)
      throw new NotFoundException(MESSAGES.BOARDS.CHECKLIST_TASK_NOT_FOUND);
    const group = await this.requireGroup(boardId, task.groupId, user);
    await this.requireGroupEditor(group, user);
    await this.db
      .delete(boardChecklistTasks)
      .where(eq(boardChecklistTasks.id, task.id));
    return { deleted: true };
  }

  async reorderTasks(
    boardId: string,
    groupId: string,
    user: AuthUser,
    orderedTaskIds: string[],
  ) {
    const group = await this.requireGroup(boardId, groupId, user);
    await this.requireGroupEditor(group, user);
    const tasks = await this.db.query.boardChecklistTasks.findMany({
      columns: { id: true },
      where: eq(boardChecklistTasks.groupId, group.id),
    });
    this.assertExactOrder(
      tasks.map(({ id }) => id),
      orderedTaskIds,
      MESSAGES.BOARDS.CHECKLIST_ORDER_INVALID,
    );
    await this.db.transaction(async (tx) => {
      for (const [position, id] of orderedTaskIds.entries()) {
        await tx
          .update(boardChecklistTasks)
          .set({ position, updatedAt: new Date() })
          .where(eq(boardChecklistTasks.id, id));
      }
    });
    return this.list(boardId, user);
  }

  private async requireGroup(
    boardId: string,
    groupId: string,
    user: AuthUser,
  ): Promise<ChecklistGroup> {
    await this.boards.requireWorkspaceMember(boardId, user);
    const group = await this.db.query.boardChecklistGroups.findFirst({
      where: and(
        eq(boardChecklistGroups.id, groupId),
        eq(boardChecklistGroups.boardId, boardId),
      ),
    });
    if (
      !group ||
      (group.visibility === 'PRIVATE' && group.createdBy !== user.id)
    ) {
      throw new NotFoundException(MESSAGES.BOARDS.CHECKLIST_GROUP_NOT_FOUND);
    }
    return group;
  }

  private async requireGroupEditor(group: ChecklistGroup, user: AuthUser) {
    if (group.visibility === 'SHARED') {
      await this.boards.requireWorkspaceMember(group.boardId, user, 'EDITOR');
      return;
    }
    const { board } = await this.boards.requireWorkspaceMember(
      group.boardId,
      user,
    );
    this.boards.assertBoardEditable(board);
    if (group.createdBy !== user.id) {
      throw new NotFoundException(MESSAGES.BOARDS.CHECKLIST_GROUP_NOT_FOUND);
    }
  }

  private async validateAssignee(
    boardId: string,
    user: AuthUser,
    assignedTo: string | null | undefined,
  ) {
    if (assignedTo == null) return;
    const { board } = await this.boards.requireWorkspaceMember(boardId, user);
    if (assignedTo === board.ownerId) return;
    const member = await this.db.query.boardMembers.findFirst({
      columns: { userId: true },
      where: and(
        eq(boardMembers.boardId, boardId),
        eq(boardMembers.userId, assignedTo),
      ),
    });
    if (!member) {
      throw new BadRequestException(MESSAGES.BOARDS.CHECKLIST_MEMBER_INVALID);
    }
  }

  private notifyAssignee(
    boardId: string,
    actorId: string,
    assignedTo: string | null,
    title: string,
  ) {
    if (assignedTo && assignedTo !== actorId) {
      void this.push.sendToUser(assignedTo, {
        title: 'Checklist task assigned',
        body: title,
        preference: 'checklistAssignments',
        data: {
          type: 'BOARD_CHECKLIST_ASSIGNMENT',
          targetId: boardId,
          targetType: 'BOARD',
        },
      });
    }
  }

  private assertExactOrder(
    currentIds: string[],
    requestedIds: string[],
    message: string,
  ) {
    const requested = new Set(requestedIds);
    if (
      requestedIds.length !== currentIds.length ||
      requested.size !== requestedIds.length ||
      currentIds.some((id) => !requested.has(id))
    ) {
      throw new BadRequestException(message);
    }
  }
}
