"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChartBar, Check, Plus } from "lucide-react";
import { MAX_POLL_OPTIONS, type ChatPoll } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { collaborationApi } from "@/lib/api";
import type { ChatMessage } from "@/lib/chat-types";
import { queryKeys } from "@/lib/queries";
import { getBoardSocket } from "@/lib/socket";

export function useChatPollUpdates(conversationId?: string) {
  const client = useQueryClient();
  useEffect(() => {
    if (!conversationId) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void getBoardSocket().then((socket) => {
      if (disposed) return;
      const change = (event: { conversationId: string; messageId: number }) => {
        if (event.conversationId === conversationId) {
          void client.invalidateQueries({ queryKey: queryKeys.poll(conversationId, event.messageId) });
        }
      };
      const reconnect = () => void client.invalidateQueries({ queryKey: queryKeys.polls(conversationId) });
      socket.on("poll:changed", change);
      socket.on("connect", reconnect);
      cleanup = () => { socket.off("poll:changed", change); socket.off("connect", reconnect); };
    }).catch(() => {});
    return () => { disposed = true; cleanup?.(); };
  }, [client, conversationId]);
}

export function ChatPollCard({ conversationId, message, initialPoll }: { conversationId: string; message: Pick<ChatMessage, "id" | "body">; initialPoll: ChatPoll }) {
  const client = useQueryClient();
  const key = queryKeys.poll(conversationId, message.id);
  const poll = useQuery({ queryKey: key, queryFn: () => collaborationApi.poll(conversationId, message.id), initialData: initialPoll, staleTime: 15_000 });
  const vote = useMutation({
    mutationFn: (option: number) => collaborationApi.vote(conversationId, message.id, option),
    onSuccess: (result) => client.setQueryData(key, result),
  });
  const total = poll.data.options.reduce((sum, option) => sum + option.votes, 0);
  return <div className="min-w-[min(13rem,100%)] space-y-2 rounded-xl bg-background/90 p-3 text-foreground ring-1 ring-border">
    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><ChartBar className="size-4" aria-hidden /> Poll</div>
    <p className="font-semibold">{message.body}</p>
    <div className="space-y-1.5" aria-label="Voting options">
      {poll.data.options.map(({ label, votes }, index) => {
        const selected = poll.data.myVote === index;
        return <Button key={label} type="button" variant={selected ? "secondary" : "outline"} aria-pressed={selected} disabled={vote.isPending}
          className="relative h-auto min-h-9 w-full justify-between overflow-hidden whitespace-normal py-2 text-start" onClick={() => vote.mutate(index)}>
          <span aria-hidden className="pointer-events-none absolute inset-y-0 start-0 bg-primary/10" style={{ width: `${total ? votes * 100 / total : 0}%` }} />
          <span className="relative flex min-w-0 items-center gap-1.5 wrap-anywhere">{selected && <Check className="size-3.5 shrink-0" aria-hidden />}{label}</span>
          <span className="relative text-xs tabular-nums" aria-label={`${votes} ${votes === 1 ? "vote" : "votes"}`}>{votes}</span>
        </Button>;
      })}
    </div>
    <p aria-live="polite" className="text-xs text-muted-foreground">{total} {total === 1 ? "vote" : "votes"}</p>
    {(vote.error || poll.error) && <p role="alert" className="text-xs text-destructive">{(vote.error ?? poll.error)?.message}</p>}
  </div>;
}

export function CreatePollButton({ conversationId, onCreated }: { conversationId: string; onCreated: (message: ChatMessage) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const last = useRef<{ signature: string; id: string }>(null);
  const labels = options.map((option) => option.trim());
  const valid = question.trim() && labels.every(Boolean) && new Set(labels.map((option) => option.toLowerCase())).size === labels.length;
  const poll = useMutation({
    mutationFn: () => {
      const text = question.trim();
      const signature = JSON.stringify([text, labels]);
      if (last.current?.signature !== signature) last.current = { signature, id: crypto.randomUUID() };
      return collaborationApi.createPoll(conversationId, { question: text, options: labels, clientId: last.current.id });
    },
    onSuccess: (message) => {
      onCreated(message);
      setOpen(false);
      setQuestion("");
      setOptions(["", ""]);
      last.current = null;
    },
  });
  return <>
    <Button type="button" size="sm" variant="ghost" onClick={() => { poll.reset(); setOpen(true); }}><ChartBar /> Create poll</Button>
    <Sheet open={open} onOpenChange={(value) => { if (!poll.isPending) setOpen(value); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>Create a poll</SheetTitle><SheetDescription>Ask the group a question. Each traveler can choose one option and change their vote.</SheetDescription></SheetHeader>
        <form className="space-y-3 px-4 pb-4" onSubmit={(event) => { event.preventDefault(); if (valid && !poll.isPending) poll.mutate(); }}>
          <div className="space-y-1"><Label htmlFor={id}>Question</Label><Input id={id} placeholder="Should we add this place to our trip?" maxLength={200} required value={question} onChange={(event) => setQuestion(event.target.value)} /></div>
          {options.map((option, index) => <div key={index} className="space-y-1">
            <Label htmlFor={`${id}-${index}`}>Option {index + 1}</Label>
            <div className="flex gap-2"><Input id={`${id}-${index}`} maxLength={100} required value={option} onChange={(event) => setOptions((current) => current.map((entry, at) => at === index ? event.target.value : entry))} />
              {options.length > 2 && <Button type="button" variant="ghost" size="sm" aria-label={`Remove option ${index + 1}`} onClick={() => setOptions((current) => current.filter((_, at) => at !== index))}>Remove</Button>}
            </div>
          </div>)}
          {labels.every(Boolean) && !valid && question.trim() && <p className="text-sm text-muted-foreground">Give each option a different label.</p>}
          {poll.error && <p role="alert" className="text-sm text-destructive">{poll.error.message}</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" type="button" disabled={options.length >= MAX_POLL_OPTIONS} onClick={() => setOptions((current) => [...current, ""])}><Plus /> Add option</Button>
            <Button type="submit" disabled={!valid || poll.isPending}>{poll.isPending ? "Posting…" : "Post poll"}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  </>;
}
