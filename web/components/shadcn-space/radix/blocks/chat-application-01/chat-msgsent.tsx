"use client";

import { type ChangeEvent, type KeyboardEvent, type SubmitEvent, useRef, useState } from "react";
import { Send } from "lucide-react";
import {
  getMentionQuery,
  MAX_CHAT_MENTIONS,
  selectDraftMention,
  serializeDraftMentions,
  updateDraftMentions,
  type DraftMention,
} from "@travel-board/shared";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Chat } from "@/components/shadcn-space/radix/blocks/chat-application-01/types";

type Props = {
  selectedChat: Chat | null;
  onSendMessage: (chatId: string, message: string, clientId: string) => void | Promise<boolean>;
  sending?: boolean;
  onTyping?: () => void;
  currentUserId?: string | null;
};

export default function ChatMsgSent(props: Props) {
  return <Composer key={props.selectedChat?.id} {...props} />;
}

function Composer({ selectedChat, onSendMessage, sending = false, onTyping, currentUserId }: Props) {
  const [msg, setMsg] = useState("");
  const [mentions, setMentions] = useState<DraftMention[]>([]);
  const [caret, setCaret] = useState<number | null>(0);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const sendingRef = useRef(false);
  const attempt = useRef<{ body: string; clientId: string } | null>(null);
  const query = focused && !dismissed && !sending && caret !== null && mentions.length < MAX_CHAT_MENTIONS
    ? getMentionQuery(msg, caret, mentions)
    : null;
  const available = (selectedChat?.members ?? []).filter((member) => member.userId !== currentUserId);
  const matches = query ? available.filter((member) => member.name.toLowerCase().includes(query.query)).slice(0, 6) : [];
  const showSuggestions = Boolean(query && available.length);
  const suggestionId = `mention-members-${selectedChat?.id ?? "empty"}`;
  const body = serializeDraftMentions(msg, mentions).trim();
  const tooLong = body.length > 2000;

  const change = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setMentions((current) => updateDraftMentions(msg, value, current, caret ?? undefined));
    setMsg(value);
    setCaret(event.target.selectionStart);
    setDismissed(false);
    setSelected(0);
    setFailed(false);
    if (value.trim()) onTyping?.();
  };

  const pick = (member: { userId: string; name: string }) => {
    if (!query) return;
    const next = selectDraftMention(msg, query, mentions, member);
    if (next.value.length > 2000) return;
    setMsg(next.value);
    setMentions(next.mentions);
    setCaret(next.cursor);
    setFailed(false);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || !showSuggestions) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      setDismissed(true);
    } else if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setSelected((current) => (current + direction + matches.length) % matches.length);
    } else if (event.key === "Enter" && matches[selected]) {
      event.preventDefault();
      pick(matches[selected]);
    }
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!body || tooLong || !selectedChat || sending || sendingRef.current) return;
    sendingRef.current = true;
    if (attempt.current?.body !== body) attempt.current = { body, clientId: crypto.randomUUID() };
    setFailed(false);
    try {
      const sent = await onSendMessage(selectedChat.id, body, attempt.current.clientId);
      if (sent === false) {
        setFailed(true);
      } else {
        attempt.current = null;
        setMsg("");
        setMentions([]);
        setCaret(0);
      }
    } catch {
      setFailed(true);
    } finally {
      sendingRef.current = false;
    }
  };

  return (
    <form onSubmit={submit} className="relative space-y-2 px-4 pb-3 pt-2">
      {showSuggestions && (
        <div id={suggestionId} role="listbox" aria-label="Conversation members" className="absolute inset-x-4 bottom-full z-10 max-h-64 overflow-auto rounded-2xl border bg-popover p-2 shadow-lg">
          {matches.length ? matches.map((member, index) => (
            <Button
              key={member.userId}
              id={`${suggestionId}-${index}`}
              role="option"
              aria-selected={selected === index}
              type="button"
              variant="ghost"
              className={`w-full justify-start rounded-xl ${selected === index ? "bg-muted" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setSelected(index)}
              onClick={() => pick(member)}
            >
              <Avatar className="size-6">
                <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
                <AvatarFallback>{member.name.charAt(0)}</AvatarFallback>
              </Avatar>
              <span className="truncate">{member.name}</span>
            </Button>
          )) : <p className="p-2 text-sm text-muted-foreground">No matching members</p>}
        </div>
      )}
      {failed || tooLong ? (
        <p role="alert" className="text-sm text-destructive">{tooLong ? "Message is too long." : "Message couldn’t be sent. Try again."}</p>
      ) : null}
      <div className="flex items-center gap-2 rounded-2xl border bg-muted/40 p-1.5">
        <Input
          ref={field}
          className="min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
          maxLength={2000}
          value={msg}
          onChange={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSelect={(event) => {
            const { selectionStart, selectionEnd } = event.currentTarget;
            setCaret(selectionStart === selectionEnd ? selectionStart : null);
          }}
          onKeyDown={onKeyDown}
          placeholder="Write a message"
          aria-label="Message"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={showSuggestions ? suggestionId : undefined}
          aria-activedescendant={showSuggestions && matches[selected] ? `${suggestionId}-${selected}` : undefined}
          disabled={sending}
        />
        <Button type="submit" size="icon" disabled={sending || !body || tooLong} className="shrink-0 rounded-xl" aria-label={failed ? "Retry message" : "Send message"}>
          <Send size={18} />
        </Button>
      </div>
    </form>
  );
}
