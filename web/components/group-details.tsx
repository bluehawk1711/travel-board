"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Users } from "lucide-react";
import { BoardMembers } from "@/components/board-members";
import { BoardNotificationPreference } from "@/components/board-notification-preference";
import { GroupInviteButton } from "@/components/chat-invitations";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchBoard } from "@/lib/api";
import { conversationTitle } from "@/lib/chat-types";
import {
  conversationQueryOptions,
  meQueryOptions,
  queryKeys,
} from "@/lib/queries";
import { initials } from "@/lib/utils";
import { getBoardSocket } from "@/lib/socket";

export function GroupDetails({ id }: { id: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [managing, setManaging] = useState(false);
  const me = useQuery(meQueryOptions);
  const group = useQuery(conversationQueryOptions(id));
  const conversation = group.data;
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void getBoardSocket().then((socket) => {
      if (cancelled) return;
      const refresh = () => void client.invalidateQueries({ queryKey: queryKeys.conversation(id) }, { cancelRefetch: false });
      socket.on("conversation:changed", refresh);
      socket.on("connect", refresh);
      cleanup = () => { socket.off("conversation:changed", refresh); socket.off("connect", refresh); };
    }).catch(() => {});
    return () => { cancelled = true; cleanup?.(); };
  }, [client, id]);
  const board = useQuery({
    queryKey: queryKeys.board(conversation?.boardId ?? ""),
    queryFn: () => fetchBoard(conversation!.boardId!),
    enabled: Boolean(managing && conversation?.boardId),
  });
  const members = conversation?.members ?? [];
  const visible = members.filter((member) =>
    member.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const title = conversation
    ? conversationTitle(conversation, me.data?.id)
    : "Group details";

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6">
      <Button variant="ghost" asChild>
        <Link href={`/chat?conversation=${encodeURIComponent(id)}`}>
          <ArrowLeft />
          Back to chat
        </Link>
      </Button>
      {group.isPending ? (
        <Card aria-busy="true" aria-label="Loading group details">
          <CardContent className="space-y-4">
            <Skeleton className="mx-auto size-20 rounded-full" />
            <Skeleton className="mx-auto h-8 w-48" />
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-14 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : group.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Group unavailable</CardTitle>
            <CardDescription role="alert">
              {group.error.message}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => void group.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : conversation?.type === "DIRECT" ? (
        <Card>
          <CardHeader>
            <CardTitle>Direct conversation</CardTitle>
            <CardDescription>
              Open the conversation to view this contact.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : conversation ? (
        <>
          <Card>
            <CardHeader className="items-center text-center">
              <Users
                className="size-20 rounded-full bg-primary/10 p-5 text-primary"
                aria-hidden
              />
              <CardTitle className="text-2xl">{title}</CardTitle>
              <CardDescription>{members.length} members</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap justify-center gap-3">
              {conversation.boardId ? (
                <>
                  <Button asChild>
                    <Link href={`/boards/${conversation.boardId}`}>
                      Open connected board
                    </Link>
                  </Button>
                  <Button variant="outline" onClick={() => setManaging(true)}>
                    Board access
                  </Button>
                </>
              ) : conversation.createdBy === me.data?.id ? (
                <GroupInviteButton group={conversation} />
              ) : null}
            </CardContent>
          </Card>
          {conversation.boardId && me.data ? (
            <Card>
              <CardContent>
                <BoardNotificationPreference
                  boardId={conversation.boardId}
                  viewerId={me.data.id}
                />
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Members</CardTitle>
              <Input
                aria-label="Find a member"
                placeholder="Find a member"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </CardHeader>
            <CardContent className="space-y-2">
              {visible.map((member) => (
                <Button
                  key={member.userId}
                  asChild
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 p-3"
                >
                  <Link href={`/u/${member.userId}`}>
                    <Avatar>
                      <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
                      <AvatarFallback>{initials(member.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 text-left">
                      <span className="block truncate">
                        {member.name}
                        {member.userId === me.data?.id ? " (you)" : ""}
                      </span>
                      {member.userId === conversation.createdBy ? (
                        <span className="block text-xs text-muted-foreground">
                          Group creator
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </Button>
              ))}
              {visible.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">
                  No matching members.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
      {managing && board.isPending ? (
        <Skeleton aria-label="Loading board access" className="h-24" />
      ) : null}
      {managing && board.isError ? (
        <Card>
          <CardContent>
            <p role="alert">{board.error.message}</p>
            <Button variant="outline" onClick={() => void board.refetch()}>
              Retry board access
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {conversation?.boardId && board.data ? (
        <BoardMembers
          boardId={conversation.boardId}
          creatorId={board.data.ownerId}
          viewerId={me.data?.id}
          canManage={board.data.role === "OWNER" && !board.data.completedAt}
          open={managing}
          onOpenChange={setManaging}
        />
      ) : null}
    </main>
  );
}
