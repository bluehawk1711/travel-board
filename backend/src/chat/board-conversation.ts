import { and, eq } from 'drizzle-orm';
import type { BoardTransaction } from '../boards/boards.service';
import { conversationMembers, conversations } from '../db/schema';

/** Call inside the board write transaction, with the board row locked or newly inserted. */
export async function addBoardChatMembers(
  tx: BoardTransaction,
  board: { id: string; ownerId: string },
  userIds: string[],
) {
  const existing = await tx.query.conversations.findFirst({
    columns: { id: true },
    where: and(
      eq(conversations.boardId, board.id),
      eq(conversations.type, 'BOARD'),
    ),
  });
  const [room] = existing
    ? [existing]
    : await tx
        .insert(conversations)
        .values({ type: 'BOARD', boardId: board.id, createdBy: board.ownerId })
        .returning({ id: conversations.id });

  if (userIds.length) {
    await tx
      .insert(conversationMembers)
      .values(userIds.map((userId) => ({ conversationId: room.id, userId })))
      .onConflictDoNothing();
  }
  return room.id;
}
