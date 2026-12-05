import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Redis } from '@upstash/redis';
import type { Server, Socket } from 'socket.io';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { createJwtSocketAuth, SocketData } from '../common/ws/jwt-socket-auth';
import { ChatService, MessagePayload } from './chat.service';
import { AuthService } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';

/**
 * Shared realtime gateway — chat now, board co-editing next (plan.md §4.5).
 * JWT is verified on the handshake; membership checks happen per event so a
 * user only ever receives data for conversations they belong to.
 */
@WebSocketGateway({
  cors: {
    // Decorators run before DI — read env directly (mirrors main.ts fallback).
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
@Injectable()
export class ChatGateway
  implements
    OnModuleInit,
    OnModuleDestroy,
    OnGatewayConnection,
    OnGatewayDisconnect
{
  @WebSocketServer() server!: Server;

  private readonly logger = new Logger(ChatGateway.name);
  /** Per-socket flood guard: socketId -> timestamps of recent message:send calls. */
  private readonly sendLog = new Map<string, number[]>();

  constructor(
    private readonly chatService: ChatService,
    private readonly jwtService: JwtService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {}

  onModuleInit(): void {
    this.server.use(
      createJwtSocketAuth(this.jwtService, (id, version) =>
        this.authService.getUserById(id, version),
      ),
    );
  }

  onModuleDestroy(): void {
    void this.server.close();
  }

  async handleConnection(socket: Socket): Promise<void> {
    const userId = this.userId(socket);
    try {
      await socket.join(this.userRoom(userId));
      await this.chatService.setOnline(userId);
    } catch {
      this.logger.warn('Could not initialize chat presence.');
    }
  }

  async handleDisconnect(socket: Socket): Promise<void> {
    const userId = this.userId(socket);
    if (userId) {
      if (!this.server.sockets.adapter.rooms.has(this.userRoom(userId))) {
        await this.chatService.setOffline(userId);
      }
    }
    this.sendLog.delete(socket.id);
  }

  // ── Client → Server events ────────────────────────────────

  /** Join (or re-join) a conversation room. */
  @SubscribeMessage('conversation:join')
  async handleJoin(
    socket: Socket,
    payload: { conversationId: string },
  ): Promise<{ ok: boolean }> {
    try {
      return {
        ok: await this.joinConversation(socket, payload.conversationId),
      };
    } catch {
      return { ok: false };
    }
  }

  private async joinConversation(
    socket: Socket,
    conversationId: string,
  ): Promise<boolean> {
    const userId = this.userId(socket);
    if (!(await this.chatService.isMember(userId, conversationId)))
      return false;
    const room = ChatService.room(conversationId);
    await socket.join(room);
    if (
      await this.chatService.isMember(userId, conversationId).catch(() => false)
    )
      return true;
    await socket.leave(room);
    return false;
  }

  /** Persist + broadcast a message. Ack tells the sender it was saved. */
  @SubscribeMessage('message:send')
  async handleSendMessage(
    socket: Socket,
    payload: { conversationId: string; body: string; clientId?: string },
  ): Promise<{ ok: boolean; message?: MessagePayload; error?: string }> {
    const userId = this.userId(socket);
    if (this.isFlooding(socket.id)) {
      return { ok: false, error: MESSAGES.CHAT.SEND_LIMIT };
    }
    try {
      const { message, recipients } = await this.chatService.sendMessage(
        userId,
        payload.conversationId,
        payload.body,
        payload.clientId,
      );
      this.broadcastMessage(message, recipients);
      return { ok: true, message };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof HttpException
            ? err.message
            : MESSAGES.CHAT.SEND_FAILED,
      };
    }
  }

  /** Broadcast typing indicator to everyone else in the room. */
  @SubscribeMessage('message:typing')
  async handleTyping(
    socket: Socket,
    payload: { conversationId: string },
  ): Promise<{ ok: boolean }> {
    const userId = this.userId(socket);
    try {
      if (!(await this.chatService.isMember(userId, payload.conversationId))) {
        return { ok: false };
      }
      const recipients = await this.chatService.getRecipientIds(
        payload.conversationId,
      );
      this.emitToRecipients(
        recipients.filter((id) => id !== userId),
        'user:typing',
        {
          conversationId: payload.conversationId,
          userId,
        },
      );
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  /** Mark a conversation read up to lastMessageId. */
  @SubscribeMessage('message:read')
  async handleRead(
    socket: Socket,
    payload: { conversationId: string; lastMessageId: number },
  ): Promise<{ ok: boolean }> {
    const userId = this.userId(socket);
    try {
      const { readThrough } = await this.chatService.markRead(
        userId,
        payload.conversationId,
        payload.lastMessageId,
      );
      await this.broadcastRead(payload.conversationId, userId, readThrough);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  async broadcastRead(
    conversationId: string,
    userId: string,
    readThrough: number,
  ) {
    const recipients = await this.chatService.getRecipientIds(conversationId);
    this.emitToRecipients(
      recipients.filter((id) => id !== userId),
      'conversation:read',
      {
        conversationId,
        userId,
        lastMessageId: readThrough,
      },
    );
  }

  // ── Server → Client broadcasts (also used by REST fallbacks) ──

  /** Broadcast a persisted message (e.g. one sent via the REST fallback). */
  broadcastMessage(message: MessagePayload, recipients: string[]): void {
    this.emitToRecipients(recipients, 'message:new', message);
  }

  broadcastConversationsChanged(
    recipients: string[],
    conversationId?: string,
  ): void {
    this.emitToRecipients(recipients, 'conversation:changed', {
      conversationId,
    });
  }

  async broadcastBoardMembershipChanged(
    boardId: string,
    extra: string[] = [],
  ): Promise<void> {
    const conversationId = await this.chatService.boardRoomId(boardId);
    const recipients = conversationId
      ? await this.chatService.getRecipientIds(conversationId)
      : [];
    this.broadcastConversationsChanged(
      [...new Set([...recipients, ...extra])],
      conversationId,
    );
  }

  broadcastInvitationsChanged(recipients: string[]): void {
    this.emitToRecipients(recipients, 'invitation:changed', {});
  }

  async broadcastPollChanged(
    conversationId: string,
    messageId: number,
  ): Promise<void> {
    this.emitToRecipients(
      await this.chatService.getRecipientIds(conversationId),
      'poll:changed',
      { conversationId, messageId },
    );
  }

  /** Relay fresh reaction counts for a message to its conversation room. */
  async broadcastReaction(
    conversationId: string,
    payload: {
      targetType: 'BOARD' | 'ITEM' | 'COMMENT' | 'MESSAGE';
      targetId: string;
      counts: { emoji: string; count: number }[];
    },
  ): Promise<void> {
    this.emitToRecipients(
      await this.chatService.getRecipientIds(conversationId),
      'reaction:changed',
      payload,
    );
  }

  private userRoom(userId: string): string {
    return `chat-user:${userId}`;
  }

  private emitToRecipients(
    recipients: string[],
    event: string,
    payload: object,
  ) {
    if (recipients.length)
      this.server
        .to(recipients.map((id) => this.userRoom(id)))
        .emit(event, payload);
  }

  // ── Helpers ───────────────────────────────────────────────

  private userId(socket: Socket): string {
    return (socket.data as SocketData).userId;
  }

  private isFlooding(socketId: string): boolean {
    const now = Date.now();
    const windowMs = 10_000;
    const maxPerWindow = 20;
    const recent = (this.sendLog.get(socketId) ?? []).filter(
      (t) => now - t < windowMs,
    );
    if (recent.length >= maxPerWindow) {
      this.sendLog.set(socketId, recent);
      return true;
    }
    recent.push(now);
    this.sendLog.set(socketId, recent);
    return false;
  }
}
