"use client";
import { Input } from "@/components/ui/input";
import { ChangeEvent, SubmitEvent, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chat } from "@/components/shadcn-space/radix/blocks/chat-application-01/types";

type Props = {
  selectedChat: Chat | null;
  onSendMessage: (
    chatId: string,
    message: string,
    clientId: string,
  ) => void | Promise<boolean>;
  /** Disables the composer while a message is being persisted. */
  sending?: boolean;
  /** Broadcast a typing indicator (parent throttles). */
  onTyping?: () => void;
};

const ChatMsgSent = ({
  selectedChat,
  onSendMessage,
  sending = false,
  onTyping,
}: Props) => {
  const [msg, setMsg] = useState<string>("");
  const [failed, setFailed] = useState(false);
  const attempt = useRef<{
    chatId: string;
    body: string;
    clientId: string;
  } | null>(null);

  const handleChatMsgChange = (e: ChangeEvent<HTMLInputElement>) => {
    setMsg(e.target.value);
    setFailed(false);
    attempt.current = null;
    if (e.target.value.trim()) {
      onTyping?.();
    }
  };

  const onChatMsgSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!msg.trim() || !selectedChat || sending) return;
    const body = msg.trim();
    if (
      !attempt.current ||
      attempt.current.chatId !== selectedChat.id ||
      attempt.current.body !== body
    ) {
      attempt.current = {
        chatId: selectedChat.id,
        body,
        clientId: crypto.randomUUID(),
      };
    }
    setFailed(false);
    const sent = await onSendMessage(
      selectedChat.id,
      body,
      attempt.current.clientId,
    );
    if (sent === false) {
      setFailed(true);
    } else {
      attempt.current = null;
      setMsg("");
    }
  };

  return (
    <>
      <form onSubmit={onChatMsgSubmit}>
        <div className="flex items-center gap-3 px-5 py-2">
          <div className="flex-1 min-w-0">
            <Input
              className="border-0 shadow-none"
              required
              maxLength={2000}
              value={msg}
              onChange={handleChatMsgChange}
              placeholder="Write a message"
              aria-label="Message"
              disabled={sending}
            />
          </div>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            disabled={sending || !msg.trim()}
            className="h-9 w-9 flex shrink-0 justify-center items-center rounded-lg hover:bg-primary/5 hover:text-primary cursor-pointer bg-transparent disabled:opacity-40"
            aria-label={failed ? "Retry message" : "Send message"}
          >
            <Send size="20" />
          </Button>
        </div>
      </form>
    </>
  );
};

export default ChatMsgSent;
