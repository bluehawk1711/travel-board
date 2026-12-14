"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Users, X } from "lucide-react";
import {
  fetchMe,
  getBoardConversation,
  listMessages,
  markChatRead,
  sendChatMessage,
} from "@/lib/api";
import {
  mergeChatMessages,
  type ChatMessage,
  type ConversationDetail,
} from "@/lib/chat-types";
import { getBoardSocket } from "@/lib/socket";
import type { BoardDetail } from "@/lib/board-types";
import ChatContent from "@/components/shadcn-space/radix/blocks/chat-application-01/chat-content";
import ChatMsgSent from "@/components/shadcn-space/radix/blocks/chat-application-01/chat-msgsent";
import type { Chat } from "@/components/shadcn-space/radix/blocks/chat-application-01/types";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CreatePollButton } from "@/components/chat-poll";

interface BoardChatProps {
  board: BoardDetail;
  onClose: () => void;
}

function toChatView(
  conversation: ConversationDetail,
  messages: ChatMessage[],
  myAvatarUrl: string | null,
): Chat {
  return {
    id: conversation.id,
    name: conversation.name ?? "Trip chat",
    thumb: myAvatarUrl ?? "",
    status: "online",
    excerpt: `${conversation.members.length} members`,
    messages,
    members: conversation.members.map((m) => ({
      userId: m.userId,
      name: m.name,
      avatarUrl: m.avatarUrl,
    })),
  };
}

export function BoardChat({ board, onClose }: BoardChatProps) {
  const [conversation, setConversation] = useState<ConversationDetail | null>(
    null,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myAvatarUrl, setMyAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loadedOlder, setLoadedOlder] = useState(false);

  const boot = useCallback(
    async (signal?: AbortSignal) => {
      // Defer past the effect's synchronous phase (set-state-in-effect rule).
      await Promise.resolve();
      setLoading(true);
      setError(null);
      try {
        const [me, conv] = await Promise.all([
          fetchMe(),
          getBoardConversation(board.id),
        ]);
        if (signal?.aborted) return;
        setCurrentUserId(me.user.id);
        setMyAvatarUrl(me.user.avatarUrl);
        const page = await listMessages(conv.id);
        if (signal?.aborted) return;
        setMessages((previous) => mergeChatMessages(previous, page.items));
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
        setConversation(conv);
        const latest = page.items.at(-1);
        if (latest) void markChatRead(conv.id, latest.id).catch(() => {});
      } catch (err) {
        if (!signal?.aborted)
          setError(
            err instanceof Error ? err.message : "Couldn't open the chat",
          );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [board.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void boot(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [boot]);

  useEffect(() => {
    if (!conversation) return;
    const id = conversation.id;
    let cancelled = false;
    let remove: (() => void) | undefined;
    void getBoardSocket()
      .then((socket) => {
        if (cancelled) return;
        const onConnect = async () => {
          const page = await listMessages(id);
          if (cancelled) return;
          setMessages((previous) => mergeChatMessages(previous, page.items));
          const latest = page.items.at(-1);
          if (latest) await markChatRead(id, latest.id);
        };
        const resync = () => {
          void onConnect().catch(() => {});
        };
        const onNew = (message: ChatMessage) => {
          if (message.conversationId !== id) return;
          setMessages((previous) => mergeChatMessages(previous, [message]));
          if (message.senderId !== currentUserId)
            socket.emit("message:read", {
              conversationId: id,
              lastMessageId: message.id,
            });
        };
        socket.on("message:new", onNew);
        socket.on("connect", resync);
        remove = () => {
          socket.off("message:new", onNew);
          socket.off("connect", resync);
        };
        if (socket.connected) resync();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      remove?.();
    };
  }, [conversation, currentUserId]);

  const loadOlder = useCallback(async () => {
    if (!conversation || !nextCursor || loadedOlder) return;
    setLoadedOlder(true);
    try {
      const page = await listMessages(conversation.id, nextCursor);
      setMessages((prev) => mergeChatMessages(prev, page.items));
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } finally {
      setLoadedOlder(false);
    }
  }, [conversation, nextCursor, loadedOlder]);

  const handleSend = useCallback(
    async (
      conversationId: string,
      body: string,
      clientId: string,
    ) => {
      setSending(true);
      setError(null);
      try {
        const message = await sendChatMessage(
          conversationId,
          body,
          clientId,
        );
        setMessages((previous) => mergeChatMessages(previous, [message]));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Send failed");
        return false;
      } finally {
        setSending(false);
      }
    },
    [],
  );

  const view = useMemo(
    () =>
      conversation ? toChatView(conversation, messages, myAvatarUrl) : null,
    [conversation, messages, myAvatarUrl],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Panel header */}
      <div className="flex shrink-0 items-center justify-between px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold">Trip chat</h3>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3.5" />
            {board.title} · {conversation?.members.length ?? board.memberCount}{" "}
            members
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 cursor-pointer"
          onClick={onClose}
          aria-label="Close chat"
        >
          <X className="size-4" />
        </Button>
      </div>
      <Separator />

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Opening chat…
        </div>
      ) : error && !conversation ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => void boot()}
          >
            Retry
          </Button>
        </div>
      ) : view ? (
        <>
          <div className="min-h-0 flex-1">
            <ChatContent selectedChat={view} currentUserId={currentUserId} />
          </div>
          <div className="shrink-0">
            {hasMore && (
              <div className="flex justify-center py-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 cursor-pointer text-xs"
                  disabled={loadedOlder}
                  onClick={() => void loadOlder()}
                >
                  Load earlier messages
                </Button>
              </div>
            )}
            {error && conversation ? (
              <p className="px-5 pb-1 text-xs text-destructive">{error}</p>
            ) : null}
            <Separator />
            <div className="px-3 pt-1"><CreatePollButton conversationId={view.id} onCreated={(message) => setMessages((previous) => mergeChatMessages(previous, [message]))} /></div>
            <ChatMsgSent
              key={view.id}
              selectedChat={view}
              currentUserId={currentUserId}
              sending={sending}
              onSendMessage={handleSend}

            />
          </div>
        </>
      ) : null}
    </div>
  );
}
