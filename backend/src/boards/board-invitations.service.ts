import {
  ForbiddenException,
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
import { boardInvitations, boardMembers, boards } from '../db/schema';
import type { AddMemberDto } from './dto/member.dto';

const INVITE_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class BoardInvitationsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly mail: MailService,
  ) {}

  async send(boardId: string, owner: AuthUser, dto: AddMemberDto) {
    const board = await this.db.query.boards.findFirst({
      where: eq(boards.id, boardId),
      columns: { ownerId: true, title: true },
    });
    if (!board || board.ownerId !== owner.id) {
      throw new ForbiddenException(MESSAGES.BOARDS.OWNER_ONLY);
    }
    const email = dto.email.trim().toLowerCase();
    const token = randomBytes(32).toString('hex');
    const tokenHash = hash(token);
    const role = dto.role ?? 'VIEWER';
    const expiresAt = new Date(Date.now() + INVITE_DURATION_MS);
    await this.db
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
    const sent = await this.mail
      .sendBoardInvitationEmail(email, token, board.title, owner.name)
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
    const now = new Date();
    return this.db.transaction(async (tx) => {
      const [invitation] = await tx
        .update(boardInvitations)
        .set({ acceptedAt: now })
        .where(
          and(
            eq(boardInvitations.tokenHash, hash(token)),
            eq(boardInvitations.email, recipient.email.toLowerCase()),
            isNull(boardInvitations.acceptedAt),
            gt(boardInvitations.expiresAt, now),
          ),
        )
        .returning({
          boardId: boardInvitations.boardId,
          role: boardInvitations.role,
        });
      if (!invitation)
        throw new NotFoundException(MESSAGES.BOARDS.INVITATION_INVALID);
      await tx
        .insert(boardMembers)
        .values({
          boardId: invitation.boardId,
          userId: recipient.id,
          role: invitation.role,
        })
        .onConflictDoNothing();
      return { boardId: invitation.boardId };
    });
  }
}
