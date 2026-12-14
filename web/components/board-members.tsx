"use client";

import { useState } from "react";
import { BoardNotificationPreference } from "@/components/board-notification-preference";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BOARD_ROLE_LABELS, MAX_GROUP_MEMBERS, type BoardInviteSelection, type BoardRole, type InviteRole } from "@travel-board/shared";
import { Trash2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TripMemberPicker } from "@/components/trip-member-picker";
import { collaborationApi, fetchBoardMembers, removeBoardMember, updateBoardMemberPermissions, updateBoardMemberRole } from "@/lib/api";
import { conversationTitle } from "@/lib/chat-types";
import { conversationListQueryOptions, queryKeys } from "@/lib/queries";
import type { SearchUser } from "@/lib/types";
import { initials } from "@/lib/utils";

type InviteMode = "people" | "group" | "email";
const inviteModes = { people: "Travelers", group: "Chat group", email: "Email" } as const;
const inviteRoles = ["EDITOR", "VIEWER"] as const;

export function BoardMembers({ boardId, creatorId, viewerId, canManage, open, onOpenChange }: {
  boardId: string;
  creatorId: string;
  viewerId?: string;
  canManage: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const [mode, setMode] = useState<InviteMode>("people");
  const [selected, setSelected] = useState<SearchUser[]>([]);
  const [groupId, setGroupId] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("EDITOR");
  const [feedback, setFeedback] = useState("");
  const membersQuery = useQuery({ queryKey: queryKeys.boardMembers(boardId), queryFn: () => fetchBoardMembers(boardId), enabled: open });
  const members = membersQuery.data ?? [];
  const exclude = new Set(members.map((member) => member.userId));
  const groupsQuery = useQuery({ ...conversationListQueryOptions, enabled: open && canManage && mode === "group" });
  const groups = groupsQuery.data?.filter((conversation) => conversation.type === "GROUP") ?? [];
  const creator = viewerId === creatorId;
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: queryKeys.board(boardId) });
    void client.invalidateQueries({ queryKey: queryKeys.boardMembers(boardId) });
  };

  const invite = useMutation({
    mutationFn: async (target: BoardInviteSelection | { email: string }) => "email" in target
      ? collaborationApi.inviteByEmail(boardId, target.email, role)
      : collaborationApi.inviteToBoard(boardId, target),
    onSuccess: (result) => {
      setFeedback("sent" in result ? "Email invitation sent." : result.invitedCount
        ? `${result.invitedCount} ${result.invitedCount === 1 ? "invitation" : "invitations"} sent.`
        : "Everyone selected already has access or a pending invitation.");
      setSelected([]);
      setGroupId("");
      setEmail("");
    },
  });
  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: BoardRole }) => updateBoardMemberRole(boardId, id, role),
    onSuccess: invalidate,
  });
  const changePermissions = useMutation({
    mutationFn: ({ id, editBoardContent }: { id: string; editBoardContent: boolean | null }) =>
      updateBoardMemberPermissions(boardId, id, editBoardContent),
    onSuccess: invalidate,
  });
  const remove = useMutation({ mutationFn: (id: string) => removeBoardMember(boardId, id), onSuccess: invalidate });
  const error = invite.error ?? changeRole.error ?? changePermissions.error ?? remove.error ?? membersQuery.error;
  const busy = invite.isPending || changeRole.isPending || changePermissions.isPending || remove.isPending;
  const canInvite = mode === "email" ? Boolean(email.trim()) : mode === "group" ? Boolean(groupId) : Boolean(selected.length);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full max-w-md flex-col gap-0 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>Travelers</SheetTitle>
          <SheetDescription>{canManage ? "Invite people and manage their board access." : "People with access to this board."}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {open && viewerId ? <BoardNotificationPreference boardId={boardId} viewerId={viewerId} /> : null}
          {canManage && <form className="space-y-3 rounded-xl border p-3" onSubmit={(event) => {
            event.preventDefault();
            if (!canInvite || busy) return;
            setFeedback("");
            invite.mutate(mode === "email" ? { email: email.trim() } : mode === "group" ? { groupId, role } : { userIds: selected.map((person) => person.id), role });
          }}>
            <h3 className="text-sm font-semibold">Invite to trip</h3>
            <div className="flex flex-wrap gap-1.5" aria-label="Invitation method">
              {(Object.keys(inviteModes) as InviteMode[]).map((value) => <Button key={value} type="button" size="sm" variant={mode === value ? "secondary" : "ghost"} aria-pressed={mode === value} onClick={() => { setMode(value); setFeedback(""); invite.reset(); }}>{inviteModes[value]}</Button>)}
            </div>
            {mode === "people" && <TripMemberPicker label="Find travelers" selected={selected} onChange={setSelected} exclude={exclude} limit={MAX_GROUP_MEMBERS} />}
            {mode === "group" && <div className="space-y-1">
              <Label>Choose a group</Label>
              {groupsQuery.isPending && <p className="text-sm text-muted-foreground" role="status">Loading groups…</p>}
              {groupsQuery.isError && <Button type="button" size="sm" variant="outline" onClick={() => void groupsQuery.refetch()}>Retry groups</Button>}
              {groupsQuery.isSuccess && !groups.length && <p className="text-sm text-muted-foreground">Groups you belong to will appear here.</p>}
              <div className="max-h-36 overflow-y-auto">
                {groups.map((group) => <Button key={group.id} type="button" size="sm" className="w-full justify-between" variant={groupId === group.id ? "secondary" : "ghost"} aria-pressed={groupId === group.id} onClick={() => setGroupId(group.id)}><span className="truncate">{conversationTitle(group, viewerId)}</span><span className="text-muted-foreground">{group.members.length}</span></Button>)}
              </div>
            </div>}
            {mode === "email" && <div className="space-y-1"><Label htmlFor="board-invite-email">Email address</Label><Input id="board-invite-email" type="email" maxLength={254} placeholder="traveler@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5" aria-label="Invitation role">
                {inviteRoles.map((value) => <Button key={value} type="button" size="sm" variant={role === value ? "secondary" : "outline"} aria-pressed={role === value} onClick={() => setRole(value)}>{BOARD_ROLE_LABELS[value]}</Button>)}
              </div>
              <Button size="sm" type="submit" disabled={busy || !canInvite}>{invite.isPending ? "Sending…" : "Send invitation"}</Button>
            </div>
            {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
          </form>}
          {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
          {membersQuery.isPending && <p role="status" className="text-sm text-muted-foreground">Loading travelers…</p>}
          <ul className="divide-y">
            {members.map((member) => {
              const canChange = canManage && member.userId !== creatorId && (creator || member.role !== "OWNER");
              return <li key={member.userId} className="flex items-center gap-2 py-2.5">
                <Avatar className="size-9"><AvatarImage src={member.user.avatarUrl ?? undefined} alt="" /><AvatarFallback>{initials(member.user.name)}</AvatarFallback></Avatar>
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{member.user.name}</p>
                {canChange ? <>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={busy} aria-label={`Role for ${member.user.name}`}>{BOARD_ROLE_LABELS[member.role]}</Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end"><DropdownMenuRadioGroup value={member.role} onValueChange={(value) => { remove.reset(); changeRole.mutate({ id: member.userId, role: value as BoardRole }); }}>
                      {(creator ? ["OWNER", ...inviteRoles] as const : inviteRoles).map((value) => <DropdownMenuRadioItem key={value} value={value}>{BOARD_ROLE_LABELS[value]}</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup></DropdownMenuContent>
                  </DropdownMenu>
                  {member.role !== "OWNER" && <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant={member.permissions.editBoardContent ? "secondary" : "outline"}
                      disabled={busy}
                      aria-label={`${member.permissions.editBoardContent ? "Restrict" : "Allow"} board editing for ${member.user.name}`}
                      onClick={() => changePermissions.mutate({ id: member.userId, editBoardContent: !member.permissions.editBoardContent })}
                    >
                      {member.permissions.editBoardContent ? "Editing allowed" : "Allow editing"}
                    </Button>
                    {member.permissions.editBoardContentOverride !== null && <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Reset editing permission for ${member.user.name}`}
                      onClick={() => changePermissions.mutate({ id: member.userId, editBoardContent: null })}
                    >Use role default</Button>}
                  </div>}
                  <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={`Remove ${member.user.name}`} onClick={() => { if (window.confirm(`Remove ${member.user.name} from this trip?`)) { changeRole.reset(); remove.mutate(member.userId); } }}><Trash2 /></Button>
                </> : <span className="text-sm text-muted-foreground">{BOARD_ROLE_LABELS[member.role]}</span>}
              </li>;
            })}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
