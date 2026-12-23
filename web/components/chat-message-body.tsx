import Link from 'next/link';
import { splitChatMessageMentions } from '@travel-board/shared';

export function ChatMessageBody({ body }: { body: string }) {
  return splitChatMessageMentions(body).map((part, index) => {
    if (part.kind === 'text') return <span key={index}>{part.text}</span>;
    if (part.kind === 'user') {
      return (
        <Link
          key={index}
          href={`/u/${part.userId}`}
          className="rounded bg-primary/10 px-1 font-semibold text-primary hover:underline"
        >
          @{part.name}
        </Link>
      );
    }
    if (part.kind === 'board') {
      return (
        <Link
          key={index}
          href={`/boards/${part.boardId}`}
          className="rounded bg-primary/10 px-1 font-medium text-primary hover:underline"
        >
          {part.title}
        </Link>
      );
    }
    return (
      <Link
        key={index}
        href={`/places/${part.placeId}`}
        className="inline-flex items-center gap-1 rounded bg-primary/10 px-1 font-medium text-primary hover:underline"
      >
        {part.title}
      </Link>
    );
  });
}
