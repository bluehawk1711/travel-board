import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Redis } from '@upstash/redis';
import type { Server, Socket } from 'socket.io';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { createJwtSocketAuth, SocketData } from '../common/ws/jwt-socket-auth';
import type { BoardItem, BoardSection } from '../db/schema';
import { BoardsService } from './boards.service';
import { AuthService } from '../auth/auth.service';

const activeKey = (boardId: string): string => `board:${boardId}:active`;

/** Minimum gap between two cursor broadcasts from the same user (ms). */
const CURSOR_THROTTLE_MS = 50;

export type BoardChangeType =
  | 'board:updated'
  | 'board:removed'
  | 'section:created'
  | 'section:updated'
  | 'section:removed'
  | 'item:created'
  | 'item:updated'
  | 'item:moved'
  | 'items:moved'
  | 'item:removed'
  | 'items:removed'
  | 'items:reordered'
  | 'sections:reordered'
  | 'canvas:nodes';

/**
 * Payload broadcast to a board room after any mutation. Carries the changed
 * entity when it is cheaply available (created/updated rows); otherwise just
 * the ids so clients can refetch. Clients treat it as last-write-wins.
 */
export interface BoardChangeEvent {
  type: BoardChangeType;
  boardId: string;
  actorId: string;
  /** ISO-8601 timestamp of the change. */
  at: string;
  /** Present for section:created / section:updated. */
  section?: BoardSection;
  /** Present for section:updated / section:removed. */
  sectionId?: string;
  /** Present for item:created / item:updated / item:moved. */
  item?: BoardItem;
  /** Present for item:moved — the destination section. */
  toSectionId?: string;
  /** Present for item:removed. */
  itemId?: string;
  /** Present for `canvas:nodes` — every row the batch touched. */
  items?: BoardItem[];
  /** Present for items:reordered / sections:reordered. */
  orderedItemIds?: string[];
  orderedSectionIds?: string[];
  /** Present for `items:moved` — every stop a bulk move/copy touched. */
  itemIds?: string[];
}

/** Emitted after a reaction toggle so open clients update counts live. */
export interface ReactionChangedPayload {
  targetType: 'BOARD' | 'ITEM' | 'COMMENT' | 'MESSAGE';
  targetId: string;
  counts: { emoji: string; count: number }[];
}

/**
 * Realtime co-editing gateway (plan.md §4.5). Shares the Socket.IO server with
 * ChatGateway; both run the same JWT handshake middleware. Rooms:
 *   board:{boardId} — receives `board:change` broadcasts + presence updates.
 * Presence: `board:{id}:active` Redis set (SADD on join, SREM on leave /
 * disconnect), broadcast as `board:presence` so collaborators see who's there.
 *
 * Writes happen through the REST endpoints (validated DTOs, permission checks
 * in the service layer) — the gateway is the notification layer, mirroring the
 * chat pattern where REST is the durable path and sockets broadcast.
 */
@WebSocketGateway({
  cors: {
    // Decorators run before DI — read env directly (mirrors main.ts fallback).
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
@Injectable()
export class BoardsGateway implements OnGatewayDisconnect {
  @WebSocketServer() server!: Server;

  private readonly logger = new Logger(BoardsGateway.name);

  constructor(
    private readonly boardsService: BoardsService,
    private readonly jwtService: JwtService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {}

  /** Last cursor broadcast per `board:user` — keeps the relay at ~20 Hz. */
  private readonly cursorTimes = new Map<string, number>();

  static room(boardId: string): string {
    return `board:${boardId}`;
  }

  onModuleInit(): void {
    this.server.use(
      createJwtSocketAuth(this.jwtService, (id, version) =>
        this.authService.getUserById(id, version),
      ),
    );
  }

  /** Clean up presence for every board room this socket had joined. */
  async handleDisconnect(socket: Socket): Promise<void> {
    const userId = this.userId(socket);
    const boards = (socket.data as SocketData).boards;
    if (!userId || !boards || boards.size === 0) {
      return;
    }
    for (const boardId of boards) {
      await this.redis.srem(activeKey(boardId), userId).catch(() => undefined);
      await this.broadcastPresence(boardId).catch(() => undefined);
    }
  }

  /** Join a board room — public boards for anyone, private boards for members. */
  @SubscribeMessage('board:join')
  async handleJoin(
    socket: Socket,
    payload: { boardId: string },
  ): Promise<{ ok: boolean }> {
    const userId = this.userId(socket);
    try {
      if (
        !payload?.boardId ||
        !(await this.boardsService.canView(payload.boardId, userId))
      ) {
        return { ok: false };
      }
      await socket.join(BoardsGateway.room(payload.boardId));
      if (!(await this.boardsService.canView(payload.boardId, userId))) {
        await socket.leave(BoardsGateway.room(payload.boardId));
        return { ok: false };
      }
      await this.redis
        .sadd(activeKey(payload.boardId), userId)
        .catch(() => undefined);
      const data = socket.data as SocketData;
      data.boards ??= new Set<string>();
      data.boards.add(payload.boardId);
      await this.broadcastPresence(payload.boardId);
      return { ok: true };
    } catch (err) {
      this.logger.warn(
        `board:join failed for user ${userId}: ${(err as Error).message}`,
      );
      return { ok: false };
    }
  }

  @SubscribeMessage('board:leave')
  async handleLeave(
    socket: Socket,
    payload: { boardId: string },
  ): Promise<{ ok: boolean }> {
    const userId = this.userId(socket);
    try {
      await socket.leave(BoardsGateway.room(payload.boardId));
      await this.redis
        .srem(activeKey(payload.boardId), userId)
        .catch(() => undefined);
      (socket.data as SocketData).boards?.delete(payload.boardId);
      await this.broadcastPresence(payload.boardId);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  /**
   * Relay a collaborator's cursor on the canvas (EDITOR_V2_PLAN.md Phase 3.4).
   *
   * Cursors are ephemeral: they are never persisted, and a stale pointer is
   * dropped by the client after a short timeout. The relay is throttled to
   * ~20 Hz per user so a drag does not flood the room.
   */
  @SubscribeMessage('board:cursor')
  handleCursor(
    socket: Socket,
    payload: { boardId?: string; x?: number; y?: number; nodeId?: string },
  ): void {
    const userId = this.userId(socket);
    const data = socket.data as SocketData;
    if (!userId || !payload?.boardId) return;
    // Only members of the board may publish a cursor into its room.
    if (
      !data.boards?.has(payload.boardId) ||
      !socket.rooms.has(BoardsGateway.room(payload.boardId))
    )
      return;
    if (
      typeof payload.x !== 'number' ||
      typeof payload.y !== 'number' ||
      !Number.isFinite(payload.x) ||
      !Number.isFinite(payload.y)
    ) {
      return;
    }

    const now = Date.now();
    const last = this.cursorTimes.get(`${payload.boardId}:${userId}`) ?? 0;
    if (now - last < CURSOR_THROTTLE_MS) return;
    this.cursorTimes.set(`${payload.boardId}:${userId}`, now);

    socket.to(BoardsGateway.room(payload.boardId)).emit('board:cursor', {
      boardId: payload.boardId,
      userId,
      x: payload.x,
      y: payload.y,
      nodeId: payload.nodeId ?? null,
      at: new Date().toISOString(),
    });
  }

  /** Recheck existing room access after a board becomes private. */
  async disconnectAccount(userId: string): Promise<void> {
    if (!this.server) return;
    const sockets = await this.server.fetchSockets();
    for (const socket of sockets) {
      if ((socket.data as SocketData).userId === userId)
        socket.disconnect(true);
    }
  }

  async evictAccountFromRooms(userId: string, rooms: string[]): Promise<void> {
    if (!this.server) return;
    for (const room of rooms) {
      const sockets = await this.server.in(room).fetchSockets();
      for (const socket of sockets) {
        if ((socket.data as SocketData).userId === userId) socket.leave(room);
      }
    }
    const boardRoom = rooms.find((room) => room.startsWith('board:'));
    if (boardRoom) {
      const boardId = boardRoom.slice('board:'.length);
      await this.redis.srem(activeKey(boardId), userId).catch(() => undefined);
      await this.broadcastPresence(boardId);
    }
  }

  async restrictBoardRoom(boardId: string): Promise<void> {
    if (!this.server) return;
    const room = BoardsGateway.room(boardId);
    const sockets = await this.server.in(room).fetchSockets();
    await Promise.all(
      sockets.map(async (socket) => {
        const { userId } = socket.data as SocketData;
        const allowed = userId
          ? await this.boardsService.canView(boardId, userId).catch(() => false)
          : false;
        if (allowed) return;
        socket.leave(room);
        if (userId)
          await this.redis
            .srem(activeKey(boardId), userId)
            .catch(() => undefined);
      }),
    );
    await this.broadcastPresence(boardId);
  }

  /** Server → room broadcast after any board mutation (incl. REST writes). */
  broadcastBoardChange(event: BoardChangeEvent): void {
    this.server
      .to(BoardsGateway.room(event.boardId))
      .emit('board:change', event);
  }

  /** Relay fresh reaction counts for a board, stop or comment. */
  broadcastReaction(boardId: string, payload: ReactionChangedPayload): void {
    this.server
      .to(BoardsGateway.room(boardId))
      .emit('reaction:changed', payload);
  }

  private async broadcastPresence(boardId: string): Promise<void> {
    const activeUserIds = (await this.redis
      .smembers(activeKey(boardId))
      .catch(() => [])) as string[];
    this.server
      .to(BoardsGateway.room(boardId))
      .emit('board:presence', { boardId, activeUserIds });
  }

  private userId(socket: Socket): string {
    return (socket.data as SocketData).userId;
  }
}
