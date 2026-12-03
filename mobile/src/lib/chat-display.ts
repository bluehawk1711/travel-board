import type { ChatMessage, ConversationSummary } from './types';
import { splitBoardMentions } from './board-mentions';

export function conversationName(
  conversation: Pick<ConversationSummary, 'type' | 'name' | 'members'>,
  myId?: string | null,
): string {
  return (
    conversation.name ||
    conversation.members.find((member) => member.userId !== myId)?.name ||
    'Conversation'
  );
}

/** Mention syntax stays in storage; previews show the board's human title. */
export function messagePreview(body: string): string {
  return splitBoardMentions(body)
    .map((part) => (part.kind === 'text' ? part.text : part.title))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function messageTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function dateKey(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function messageDay(iso: string, now = new Date()): string {
  if (dateKey(iso) === dateKey(now.toISOString())) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (dateKey(iso) === dateKey(yesterday.toISOString())) return 'Yesterday';
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString([], {
        day: 'numeric',
        month: 'short',
        ...(date.getFullYear() !== now.getFullYear()
          ? { year: 'numeric' }
          : {}),
      });
}

export function conversationTime(iso?: string | null): string {
  if (!iso) return '';
  const day = messageDay(iso);
  return day === 'Today' ? messageTime(iso) : day;
}

/** Cursor pages and live broadcasts overlap. A message appears exactly once. */
export function mergeChatMessages(
  history: ChatMessage[],
  live: ChatMessage[],
): ChatMessage[] {
  const byId = new Map(history.map((message) => [String(message.id), message]));
  for (const message of live) byId.set(String(message.id), message);
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}
