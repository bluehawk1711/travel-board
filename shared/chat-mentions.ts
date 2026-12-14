const UUID_PATTERN =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const MESSAGE_TOKEN_SOURCE = String.raw`\[\[(board|user):(${UUID_PATTERN}):([^\]]{0,120})\]\]`;
const USER_TOKEN_SOURCE = String.raw`\[\[user:(${UUID_PATTERN}):([^\]]{0,120})\]\]`;

export const MAX_CHAT_MENTIONS = 20;

export interface DraftMention {
  start: number;
  end: number;
  userId: string;
  name: string;
}

export function getMentionQuery(
  input: string,
  cursor: number,
  mentions: readonly DraftMention[],
) {
  const before = input.slice(0, cursor);
  const match = /(?:^|[\s(])@([\p{L}\p{N}_.-]*(?: [\p{L}\p{N}_.-]+)*)$/u.exec(before);
  if (!match || match[1]!.length > 120) return null;
  const start = cursor - match[1]!.length - 1;
  if (mentions.some((mention) => start < mention.end && cursor > mention.start)) return null;
  return { start, end: cursor, query: match[1]!.toLowerCase() };
}

/** Keep selected identities attached to their text as the rest of the draft changes. */
export function updateDraftMentions(
  previous: string,
  next: string,
  mentions: DraftMention[],
  selectionStart = previous.length,
): DraftMention[] {
  if (previous === next || !mentions.length) return mentions;
  let start = 0;
  while (start < Math.min(previous.length, next.length) && previous[start] === next[start]) {
    start++;
  }
  // Anchor repeated text to the previous caret when the suffix confirms the edit.
  const shift = next.length - previous.length;
  if (shift > 0 && selectionStart < start && previous.slice(selectionStart) === next.slice(selectionStart + shift)) {
    start = selectionStart;
  }
  let end = previous.length;
  let nextEnd = next.length;
  while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) {
    end--;
    nextEnd--;
  }
  return mentions.flatMap((mention) => {
    if (mention.end <= start) return [mention];
    if (mention.start < end) return [];
    return [{ ...mention, start: mention.start + shift, end: mention.end + shift }];
  });
}

export function selectDraftMention(
  input: string,
  range: { start: number; end: number },
  mentions: DraftMention[],
  member: { userId: string; name: string },
) {
  const name = safeMentionLabel(member.name) || 'Traveler';
  const label = `@${name}`;
  const rest = input.slice(range.end);
  const followedByPunctuation = /^[,.;:!?)]/.test(rest);
  const separator = followedByPunctuation || rest.startsWith(' ') ? '' : ' ';
  const value = input.slice(0, range.start) + label + separator + rest;
  const end = range.start + label.length;
  return {
    value,
    cursor: followedByPunctuation ? end : end + 1,
    mentions: [
      ...mentions.flatMap((mention) => {
        if (mention.end <= range.start) return [mention];
        if (mention.start < range.end) return [];
        const shift = value.length - input.length;
        return [{ ...mention, start: mention.start + shift, end: mention.end + shift }];
      }),
      { ...member, name, start: range.start, end },
    ].sort((a, b) => a.start - b.start),
  };
}

/** Convert only explicitly selected mentions to the existing wire format. */
export function serializeDraftMentions(input: string, mentions: readonly DraftMention[]): string {
  let offset = 0;
  let result = '';
  for (const mention of mentions) {
    result += input.slice(offset, mention.start) + formatUserMentionToken(mention.userId, mention.name);
    offset = mention.end;
  }
  return result + input.slice(offset);
}

export type ChatMessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'board'; boardId: string; title: string }
  | { kind: 'user'; userId: string; name: string };

export function safeMentionLabel(value: string): string {
  return value.replace(/[\[\]\r\n\u0000-\u001f]/g, '').trim().slice(0, 120);
}

export function formatUserMentionToken(userId: string, name: string): string {
  return `[[user:${userId}:${safeMentionLabel(name) || 'Traveler'}]]`;
}

export function insertUserMentionToken(
  draft: string,
  member: { userId: string; name: string },
): string {
  const token = formatUserMentionToken(member.userId, member.name);
  const trimmed = draft.replace(/\s+$/, '');
  return trimmed ? `${trimmed} ${token} ` : `${token} `;
}

export function parseUserMentionIds(body: string): string[] {
  const ids = new Set<string>();
  for (const match of body.matchAll(new RegExp(USER_TOKEN_SOURCE, 'g'))) {
    ids.add(match[1]!.toLowerCase());
  }
  return [...ids];
}

/** Replace client labels with the current names of verified conversation members. */
export function canonicalizeUserMentions(
  body: string,
  memberNames: ReadonlyMap<string, string>,
): string {
  return body.replace(
    new RegExp(USER_TOKEN_SOURCE, 'g'),
    (token, rawUserId: string) => {
      const userId = rawUserId.toLowerCase();
      const name = memberNames.get(userId);
      return name ? formatUserMentionToken(userId, name) : token;
    },
  );
}

/** Split stored board and user mention tokens for rich message rendering. */
export function splitChatMessageMentions(body: string): ChatMessagePart[] {
  const parts: ChatMessagePart[] = [];
  let cursor = 0;
  for (const match of body.matchAll(new RegExp(MESSAGE_TOKEN_SOURCE, 'g'))) {
    const index = match.index ?? 0;
    if (index > cursor) parts.push({ kind: 'text', text: body.slice(cursor, index) });
    const kind = match[1];
    const id = match[2]!;
    const label = safeMentionLabel(match[3]!);
    if (kind === 'user') {
      parts.push({ kind: 'user', userId: id.toLowerCase(), name: label || 'Traveler' });
    } else {
      parts.push({ kind: 'board', boardId: id, title: label || 'Board' });
    }
    cursor = index + match[0].length;
  }
  if (cursor < body.length) parts.push({ kind: 'text', text: body.slice(cursor) });
  return parts.length ? parts : [{ kind: 'text', text: body }];
}

/** Human-readable preview for inbox rows and push excerpts. */
export function chatMessagePreview(body: string): string {
  return splitChatMessageMentions(body)
    .map((part) =>
      part.kind === 'text'
        ? part.text
        : part.kind === 'user'
          ? `@${part.name}`
          : part.title,
    )
    .join('');
}
