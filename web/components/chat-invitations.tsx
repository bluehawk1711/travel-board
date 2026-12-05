"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, UserPlus } from "lucide-react";
import { BOARD_ROLE_LABELS, MAX_GROUP_MEMBERS, type CollaborationInvitation } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TripMemberPicker } from "@/components/trip-member-picker";
import { collaborationApi } from "@/lib/api";
import type { ConversationDetail } from "@/lib/chat-types";
import { queryKeys } from "@/lib/queries";
import { getBoardSocket } from "@/lib/socket";
import type { SearchUser } from "@/lib/types";

export function ChatInvitations({ onGroup }: { onGroup: (id: string) => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const query = useQuery({ queryKey: queryKeys.invitations, queryFn: collaborationApi.invitations, refetchInterval: 30_000 });
  const invitations = query.data ?? [];
  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void getBoardSocket().then((socket) => {
      if (disposed) return;
      const refresh = () => void client.invalidateQueries({ queryKey: queryKeys.invitations });
      socket.on("invitation:changed", refresh);
      socket.on("connect", refresh);
      cleanup = () => { socket.off("invitation:changed", refresh); socket.off("connect", refresh); };
    }).catch(() => {});
    return () => { disposed = true; cleanup?.(); };
  }, [client]);
  const response = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => collaborationApi.respond(id, accept),
    onSuccess: (joined, { id }) => {
      client.setQueryData<CollaborationInvitation[]>(queryKeys.invitations, (current) => current?.filter((invite) => invite.id !== id));
      void client.invalidateQueries({ queryKey: queryKeys.invitations });
      void client.invalidateQueries({ queryKey: queryKeys.conversations });
      if (joined.boardId) { setOpen(false); void client.invalidateQueries({ queryKey: queryKeys.myBoards }); router.push(`/boards/${joined.boardId}`); }
      if (joined.conversationId) { setOpen(false); onGroup(joined.conversationId); }
    },
    onError: () => void client.invalidateQueries({ queryKey: queryKeys.invitations }),
  });
  const count = invitations.length;
  return <>
    <Button size="sm" type="button" variant="ghost" onClick={() => { response.reset(); setOpen(true); }}><Mail /> Invitations{count > 0 ? ` (${count})` : ""}</Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>Invitations</SheetTitle><SheetDescription>Review invitations to boards and group chats.</SheetDescription></SheetHeader>
        <div className="space-y-3 px-4 pb-4">
          {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading invitations…</p>}
          {query.isError && <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry invitations</Button>}
          {response.error && <p role="alert" className="text-sm text-destructive">{response.error.message}</p>}
          {query.isSuccess && !count && <p className="text-sm text-muted-foreground">No pending invitations.</p>}
          {invitations.map((invite) => <div key={invite.id} className="space-y-2 rounded-xl border p-3">
            <p className="font-semibold">{invite.title}</p>
            <p className="text-sm text-muted-foreground">{invite.inviterName} invited you {invite.role ? `as a ${BOARD_ROLE_LABELS[invite.role]}` : "to join this group"}.</p>
            <div className="flex gap-2">
              <Button size="sm" disabled={response.isPending} onClick={() => response.mutate({ id: invite.id, accept: true })}>Accept</Button>
              <Button size="sm" variant="outline" disabled={response.isPending} onClick={() => response.mutate({ id: invite.id, accept: false })}>Decline</Button>
            </div>
          </div>)}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}

export function GroupInviteButton({ group }: { group: ConversationDetail }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SearchUser[]>([]);
  const invite = useMutation({
    mutationFn: () => collaborationApi.inviteToGroup(group.id, selected.map((person) => person.id)),
    onSuccess: () => setSelected([]),
  });
  const remaining = Math.max(0, MAX_GROUP_MEMBERS - group.members.length);
  return <>
    <Button size="sm" type="button" variant="ghost" onClick={() => setOpen(true)}><UserPlus /> Invite members</Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>Invite group members</SheetTitle><SheetDescription>People can accept your invitation from Chats.</SheetDescription></SheetHeader>
        <div className="space-y-3 px-4 pb-4">
          {remaining ? <TripMemberPicker selected={selected} onChange={setSelected} label="Find people" limit={remaining} exclude={new Set(group.members.map((member) => member.userId))} />
            : <p className="text-sm text-muted-foreground">This group has reached its member limit.</p>}
          <Button disabled={!selected.length || invite.isPending} onClick={() => invite.mutate()}>{invite.isPending ? "Sending…" : "Send invitations"}</Button>
          {invite.data && <p role="status" className="text-sm text-muted-foreground">{invite.data.invitedCount ? `${invite.data.invitedCount} sent.` : "Everyone selected already has an invitation or is in this group."}</p>}
          {invite.error && <p role="alert" className="text-sm text-destructive">{invite.error.message}</p>}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}
