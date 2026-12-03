import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MESSAGES } from '../common/messages';
import type { AuthUser } from '../auth/auth.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendImageMessageDto, SendMessageDto } from './dto/send-message.dto';
import { MarkReadDto } from './dto/mark-read.dto';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { MAX_IMAGE_BYTES } from '../uploads/image-file';

@ApiTags('chat')
@ApiBearerAuth('bearer')
@Controller('chat')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatGateway: ChatGateway,
  ) {}

  /** All conversations the user is a member of, with last message + unread count. */
  @Get('conversations')
  listConversations(@CurrentUser() user: AuthUser) {
    return this.chatService.listConversations(user.id);
  }

  /** Create a DIRECT or GROUP conversation. */
  @Post('conversations')
  createConversation(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateConversationDto,
  ) {
    if (dto.type === 'DIRECT') {
      if (!dto.userId) {
        throw new BadRequestException(MESSAGES.CHAT.DIRECT_USER_REQUIRED);
      }
      return this.chatService.getOrCreateDirect(user.id, dto.userId);
    }
    return this.chatService.createGroup(user.id, dto);
  }

  @Get('conversations/:conversationId')
  getConversation(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.chatService.getConversationDetail(user.id, conversationId);
  }

  /** Paginated message history (newest-first page, cursor = oldest id seen). */
  @Get('conversations/:conversationId/messages')
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.chatService.listMessages(
      user.id,
      conversationId,
      query.cursor,
      query.limit ?? 50,
    );
  }

  /** REST fallback for sending — sockets preferred, but this never loses a message. */
  @Post('conversations/:conversationId/messages')
  async sendMessage(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    const { message, recipients } = await this.chatService.sendMessage(
      user.id,
      conversationId,
      dto.body,
      dto.clientId,
    );
    this.chatGateway.broadcastMessage(message, recipients);
    return message;
  }

  @Post('conversations/:conversationId/images')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_IMAGE_BYTES,
        files: 1,
        fields: 2,
        fieldSize: 8_000,
      },
    }),
  )
  async sendImage(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: SendImageMessageDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException(MESSAGES.UPLOADS.NO_FILE);
    const { message, recipients } = await this.chatService.sendMessage(
      user.id,
      conversationId,
      dto.body ?? '',
      dto.clientId,
      file,
    );
    this.chatGateway.broadcastMessage(message, recipients);
    return message;
  }

  @Get('conversations/:conversationId/messages/:messageId/image')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async getImage(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Param('messageId', ParseIntPipe) messageId: number,
  ) {
    const { stream, contentType } = await this.chatService.openImage(
      user.id,
      conversationId,
      messageId,
    );
    return new StreamableFile(stream, { type: contentType });
  }

  @Post('conversations/:conversationId/read')
  async markRead(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: MarkReadDto,
  ) {
    const result = await this.chatService.markRead(
      user.id,
      conversationId,
      dto.lastMessageId,
    );
    await this.chatGateway.broadcastRead(
      conversationId,
      user.id,
      result.readThrough,
    );
    return result;
  }

  /** Get or create the per-board collaboration room (board members only). */
  @Get('boards/:boardId')
  boardConversation(
    @CurrentUser() user: AuthUser,
    @Param('boardId', ParseUUIDPipe) boardId: string,
  ) {
    return this.chatService.getOrCreateBoardConversation(user.id, boardId);
  }

  /** Presence lookup: GET /chat/presence?userIds=a,b,c */
  @Get('presence')
  presence(@Query('userIds') userIds?: string) {
    const ids = (userIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return this.chatService.getPresence(ids);
  }
}
