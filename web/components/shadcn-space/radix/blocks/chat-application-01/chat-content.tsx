"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowLeft, PanelRight } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Chat,
  ChatMessage,
} from "@/components/shadcn-space/radix/blocks/chat-application-01/types";
import ChatInsideSidebar from "@/components/shadcn-space/radix/blocks/chat-application-01/chatinside-sidebar";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { fetchChatImage } from "@/lib/api";
import { ChatPollCard, useChatPollUpdates } from "@/components/chat-poll";
import { ChatMessageBody } from "@/components/chat-message-body";

type Props = {
  selectedChat: Chat | null;
  /** Current user's id so messages can be aligned mine/theirs. */
  currentUserId?: string | null;
  onClickMobile?: (event: React.MouseEvent<HTMLElement>) => void;
  onOpenDetails?: () => void;
};

function ChatPhoto({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: number;
}) {
  const preview = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const node = preview.current;
    if (!node) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void fetchChatImage(conversationId, messageId, controller.signal)
        .then((blob) => {
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted && reason instanceof Error)
            setError(reason.message);
        });
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [conversationId, messageId, retry]);

  return (
    <div ref={preview} className="mb-1 min-h-16 overflow-hidden rounded-md">
      {url ? (
        <Image
          src={url}
          alt="Photo shared in chat"
          width={280}
          height={180}
          unoptimized
          className="h-auto max-h-64 w-auto max-w-full object-contain"
        />
      ) : error ? (
        <Button
          size="sm"
          variant="ghost"
          type="button"
          title={error}
          onClick={() => {
            setError(undefined);
            setRetry(retry + 1);
          }}
        >
          Retry photo
        </Button>
      ) : (
        <div role="status" className="p-2 text-xs text-muted-foreground">
          Loading photo…
        </div>
      )}
    </div>
  );
}

const ChatContent = ({ selectedChat, currentUserId, onClickMobile, onOpenDetails }: Props) => {
  useChatPollUpdates(selectedChat?.id);
  const [isRightSide, setIsRightSide] = useState(true);
  const [isOpenMedia, setIsOpenMedia] = useState(false);

  const handleButtonClick = () => setIsRightSide(!isRightSide);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [selectedChat?.id, selectedChat?.messages?.length]);

  if (!selectedChat) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        No conversation selected
      </div>
    );
  }

  const isMine = (msg: ChatMessage) =>
    currentUserId != null && msg.senderId === currentUserId;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onClickMobile && (
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Back to conversations"
                onClick={onClickMobile}
              >
                <ArrowLeft aria-hidden />
              </Button>
            )}
            <div className="relative sm:min-w-12 min-w-9">
              {selectedChat.thumb ? (
                <img
                  src={selectedChat.thumb}
                  height={48}
                  width={48}
                  alt="user"
                  className="rounded-full sm:h-12 sm:w-12 h-9 w-9"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground sm:h-12 sm:w-12">
                  {selectedChat.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span
                className={cn(
                  "p-0 h-2 w-2 rounded-full absolute bottom-1 inset-e-0",
                  selectedChat.status === "online"
                    ? "bg-teal-400"
                    : selectedChat.status === "busy"
                      ? "bg-red-500"
                      : selectedChat.status === "away"
                        ? "bg-amber-300"
                        : "bg-orange-400",
                )}
              />
            </div>
            <div>
              <Button variant="ghost" className="h-auto justify-start p-0 text-base font-semibold"
                onClick={onOpenDetails} disabled={!onOpenDetails} aria-label={`View ${selectedChat.name} details`}>
                {selectedChat.name}
              </Button>
              <div className="text-sm text-muted-foreground line-clamp-1">
                {selectedChat.excerpt ||
                  `${selectedChat.members.length} members`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="hidden xl:inline-flex"
              aria-label="Conversation details"
              aria-expanded={onOpenDetails ? undefined : isRightSide}
              onClick={onOpenDetails ?? handleButtonClick}
            >
              <PanelRight aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="xl:hidden"
              aria-label="Conversation details"
              onClick={onOpenDetails ?? (() => setIsOpenMedia(true))}
            >
              <PanelRight aria-hidden />
            </Button>
          </div>
        </div>
      </div>

      <Separator />
      <div className="flex min-h-0 w-full flex-1">
        <div className="min-w-0 flex-1">
          <div
            className={`${
              !isRightSide ? "border-none" : "xl:border-e"
            } border-border h-full flex flex-col`}
          >
            {/* Chat messages scroll container */}
            <div className="flex-1 min-h-0 overflow-hidden">
              <ScrollArea className="h-full">
                <div className="px-5 py-5">
                  {selectedChat.messages.map((msg: ChatMessage) => (
                    <div
                      className="flex gap-3 mb-7.5"
                      key={`${msg.id}-${msg.createdAt}`}
                    >
                      {isMine(msg) ? (
                        <div className="flex justify-end w-full">
                          <div className="min-w-0">
                            <div
                              className="text-xs text-muted-foreground font-medium mb-1 block text-end"
                              suppressHydrationWarning
                            >
                              {formatDistanceToNowStrict(
                                new Date(msg.createdAt),
                                { addSuffix: false },
                              )}{" "}
                              ago
                            </div>
                            <div className="ms-auto max-w-md rounded-lg bg-primary/12 px-3 py-2 text-sm wrap-break-word">
                              {msg.hasImage && (
                                <ChatPhoto
                                  conversationId={selectedChat.id}
                                  messageId={msg.id}
                                />
                              )}
                              {msg.poll ? <ChatPollCard conversationId={selectedChat.id} message={msg} initialPoll={msg.poll} /> : <ChatMessageBody body={msg.body} />}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex min-w-0 gap-3">
                          <div className="w-10 shrink-0">
                            {msg.senderAvatarUrl ? (
                              <img
                                src={msg.senderAvatarUrl}
                                height={40}
                                width={40}
                                alt={msg.senderName}
                                className="rounded-full"
                              />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                {msg.senderName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div
                              className="text-xs text-muted-foreground font-normal mb-1 block"
                              suppressHydrationWarning
                            >
                              {msg.senderName},{" "}
                              {formatDistanceToNowStrict(
                                new Date(msg.createdAt),
                                { addSuffix: false },
                              )}{" "}
                              ago
                            </div>
                            <div className="max-w-md rounded-lg bg-muted px-3 py-2 text-sm wrap-break-word">
                              {msg.hasImage && (
                                <ChatPhoto
                                  conversationId={selectedChat.id}
                                  messageId={msg.id}
                                />
                              )}
                              {msg.poll ? <ChatPollCard conversationId={selectedChat.id} message={msg} initialPoll={msg.poll} /> : <ChatMessageBody body={msg.body} />}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={bottomRef} />
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
        {isRightSide && (
          <aside
            className="hidden w-56 shrink-0 overflow-hidden xl:block"
            aria-label="Conversation members"
          >
            <ChatInsideSidebar selectedChat={selectedChat} />
          </aside>
        )}
        <Sheet open={isOpenMedia} onOpenChange={setIsOpenMedia}>
          <SheetContent side="right" className="">
            <SheetTitle className="sr-only">Conversation details</SheetTitle>
            <ChatInsideSidebar selectedChat={selectedChat} />
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
};

export default ChatContent;
