"use client";
import { Input } from "@/components/ui/input";
import { ChangeEvent, SubmitEvent, useRef, useState } from "react";
import { ImagePlus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chat } from "@/components/shadcn-space/radix/blocks/chat-application-01/types";

type Props = {
  selectedChat: Chat | null;
  onSendMessage: (
    chatId: string,
    message: string,
    clientId: string,
    image?: File,
  ) => void | Promise<boolean>;
  /** Disables the composer while a message is being persisted. */
  sending?: boolean;
  /** Broadcast a typing indicator (parent throttles). */
  onTyping?: () => void;
  allowImages?: boolean;
};

const ChatMsgSent = ({
  selectedChat,
  onSendMessage,
  sending = false,
  onTyping,
  allowImages = false,
}: Props) => {
  const [msg, setMsg] = useState<string>("");
  const [failed, setFailed] = useState(false);
  const [image, setImage] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const attempt = useRef<{
    chatId: string;
    body: string;
    clientId: string;
  } | null>(null);

  function chooseImage(file?: File) {
    setImage(file);
    setFailed(false);
    attempt.current = null;
    if (fileInput.current) fileInput.current.value = "";
  }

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
    if ((!msg.trim() && !image) || !selectedChat || sending) return;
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
      image,
    );
    if (sent === false) {
      setFailed(true);
    } else {
      attempt.current = null;
      setMsg("");
      setImage(undefined);
    }
  };

  return (
    <>
      <form onSubmit={onChatMsgSubmit}>
        {image && (
          <div className="flex min-w-0 items-center gap-2 px-5 pt-2 text-sm">
            <ImagePlus className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{image.name}</span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Remove photo"
              disabled={sending}
              onClick={() => chooseImage()}
            >
              <X aria-hidden />
            </Button>
          </div>
        )}
        <div className="flex items-center gap-3 px-5 py-2">
          {allowImages && (
            <>
              <Input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                aria-label="Choose a photo"
                className="hidden"
                onChange={(event) =>
                  chooseImage(event.currentTarget.files?.[0])
                }
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Attach photo"
                disabled={sending}
                onClick={() => fileInput.current?.click()}
              >
                <ImagePlus aria-hidden />
              </Button>
            </>
          )}
          <div className="flex-1 min-w-0">
            <Input
              className="border-0 shadow-none"
              required={!image}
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
            disabled={sending || (!msg.trim() && !image)}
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
