import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser } from '../auth/auth.service';
import { MailService } from '../common/mail/mail.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardInvitations, boards } from '../db/schema';
import type { AddMemberDto } from './dto/member.dto';
import { BoardsService } from './boards.service';

const INVITE_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class BoardInvitationsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly mail: MailService,
    private readonly boardsService: BoardsService,
  ) {}

  async send(boardId: string, owner: AuthUser, dto: AddMemberDto) {
    const email = dto.email.trim().toLowerCase();
    const token = randomBytes(32).toString('hex');
    const tokenHash = hash(token);
    const role = dto.role ?? 'VIEWER';
    const expiresAt = new Date(Date.now() + INVITE_DURATION_MS);
    const title = await this.db.transaction(async (tx) => {
      const { board } = await this.boardsService.requireWorkspaceMember(
        boardId,
        owner,
        'OWNER',
        tx,
      );
      this.boardsService.assertBoardEditable(board);
      await tx
        .insert(boardInvitations)
        .values({
          boardId,
          email,
          role,
          tokenHash,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: [boardInvitations.boardId, boardInvitations.email],
          set: { role, tokenHash, expiresAt, acceptedAt: null },
        });
      return board.title;
    });
    const sent = await this.mail
      .sendBoardInvitationEmail(email, token, title, owner.name)
      .catch(() => false);
    if (!sent) {
      await this.db
        .delete(boardInvitations)
        .where(eq(boardInvitations.tokenHash, tokenHash));
      throw new ServiceUnavailableException(
        MESSAGES.BOARDS.INVITATION_DELIVERY_FAILED,
      );
    }
    return { sent: true, expiresAt: expiresAt.toISOString() };
  }

  async accept(token: string, recipient: AuthUser) {
    const tokenHash = hash(token);
    const where = and(
      eq(boardInvitations.tokenHash, tokenHash),
      eq(boardInvitations.email, recipient.email.toLowerCase()),
      isNull(boardInvitations.acceptedAt),
      gt(boardInvitations.expiresAt, new Date()),
    );
    return this.db.transaction(async (tx) => {
      const pending = await tx.query.boardInvitations.findFirst({ where });
      if (!pending)
        throw new NotFoundException(MESSAGES.BOARDS.INVITATION_INVALID);
      const [board] = await tx
        .select()
        .from(boards)
        .where(eq(boards.id, pending.boardId))
        .for('update');
      if (!board || board.completedAt)
        throw new NotFoundException(MESSAGES.BOARDS.INVITATION_INVALID);
      const [invitation] = await tx
        .update(boardInvitations)
        .set({ acceptedAt: new Date() })
        .where(where)
        .returning({
          boardId: boardInvitations.boardId,
          role: boardInvitations.role,
        });
      if (!invitation)
        throw new NotFoundException(MESSAGES.BOARDS.INVITATION_INVALID);
      await this.boardsService.joinBoard(
        tx,
        board,
        recipient.id,
        invitation.role,
      );
      return { boardId: invitation.boardId };
    });
  }
}
