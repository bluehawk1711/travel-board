/**
 * Board mentions in chat.
 *
 * A mention is stored in the message body as `[[board:<uuid>:<title>]]`, so a
 * plain-text backend needs no schema change, older clients still see readable
 * text, and every client can render a tappable chip without an extra lookup.
 * The title is a display hint; the id is the source of truth.
 */

export interface BoardMention {
  kind: 'board';
  boardId: string;
  title: string;
}

export type MessagePart = { kind: 'text'; text: string } | BoardMention;

const MENTION_SOURCE = String.raw`\[\[board:([0-9a-fA-F-]{36}):([^\]]{0,120})\]\]`;

/** Split a message body into text and board mentions, in order. */
export function splitBoardMentions(body: string): MessagePart[] {
  const pattern = new RegExp(MENTION_SOURCE, 'g');
  const parts: MessagePart[] = [];
  let cursor = 0;

  for (const match of body.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      parts.push({ kind: 'text', text: body.slice(cursor, index) });
    }
    parts.push({
      kind: 'board',
      boardId: match[1]!,
      title: match[2] || 'Board',
    });
    cursor = index + match[0].length;
  }

  if (cursor < body.length) {
    parts.push({ kind: 'text', text: body.slice(cursor) });
  }
  // A body with no mentions is one text part (never an empty array).
  return parts.length > 0 ? parts : [{ kind: 'text', text: body }];
}

/** True when the body contains at least one board mention. */
export function hasBoardMention(body: string): boolean {
  return new RegExp(MENTION_SOURCE).test(body);
}

/**
 * Append a mention token to the composer, keeping a single space between
 * tokens and any existing draft.
 */
export function insertBoardMention(
  draft: string,
  board: { id: string; title: string },
): string {
  const safeTitle = board.title.replace(/[[\]]/g, '').slice(0, 120);
  const token = `[[board:${board.id}:${safeTitle}]]`;
  const trimmed = draft.replace(/\s+$/, '');
  return trimmed ? `${trimmed} ${token} ` : `${token} `;
}
