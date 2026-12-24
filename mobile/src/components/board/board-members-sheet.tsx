import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BOARD_ROLE_LABELS, MAX_GROUP_MEMBERS, type BoardInviteSelection, type BoardRole, type InviteRole } from '@travel-board/shared';
import { Avatar } from '@/components/avatar';
import { TripMemberPicker } from '@/components/board/trip-pickers';
import { TripError, TripField, TripPanel, tripStyles } from '@/components/board/workspace-controls';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { AppSelect } from '@/components/ui/app-select';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { api, collaborationApi } from '@/lib/api';
import { conversationName } from '@/lib/chat-display';
import { queryKeys } from '@/lib/query-keys';
import type { SearchUser } from '@/lib/types';

const modes = { people: 'Travelers', group: 'Chat group', email: 'Email' } as const;
const roles = ['EDITOR', 'VIEWER'] as const;
const roleOptions = roles.map((value) => ({ value, label: BOARD_ROLE_LABELS[value] }));
const adminRoleOptions = [{ value: 'OWNER' as const, label: BOARD_ROLE_LABELS.OWNER }, ...roleOptions];

export function BoardMembersSheet({ boardId, creatorId, viewerId, manage, onClose }: {
  boardId: string;
  creatorId: string;
  viewerId?: string;
  manage: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [mode, setMode] = useState<keyof typeof modes>('people');
  const [selected, setSelected] = useState<SearchUser[]>([]);
  const [groupId, setGroupId] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('EDITOR');
  const [managing, setManaging] = useState<string>();
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [feedback, setFeedback] = useState('');
  const query = useQuery({ queryKey: queryKeys.boardMembers(boardId), queryFn: () => api.getBoardMembers(boardId) });
  const members = query.data ?? [];
  const groupQuery = useQuery({ queryKey: queryKeys.conversations(), queryFn: api.getConversations, enabled: manage && mode === 'group' });
  const groups = groupQuery.data?.filter((conversation) => conversation.type === 'GROUP') ?? [];
  const creator = viewerId === creatorId;
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: queryKeys.board(boardId) });
    void client.invalidateQueries({ queryKey: queryKeys.boardMembers(boardId) });
  };

  const invite = useMutation({
    mutationFn: async (target: BoardInviteSelection | { email: string }) => 'email' in target
      ? collaborationApi.inviteByEmail(boardId, target.email, role)
      : collaborationApi.inviteToBoard(boardId, target),
    onSuccess: (result) => {
      setFeedback('sent' in result ? 'Email invitation sent.' : result.invitedCount
        ? `${result.invitedCount} ${result.invitedCount === 1 ? 'invitation' : 'invitations'} sent.`
        : 'Everyone selected already has access or a pending invitation.');
      setSelected([]); setGroupId(''); setEmail('');
    },
  });
  const change = useMutation({
    mutationFn: ({ id, role }: { id: string; role: BoardRole }) => api.updateBoardMemberRole(boardId, id, role),
    onSuccess: invalidate,
  });
  const changePermissions = useMutation({
    mutationFn: ({ id, editBoardContent }: { id: string; editBoardContent: boolean | null }) =>
      api.updateBoardMemberPermissions(boardId, id, editBoardContent),
    onSuccess: invalidate,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.removeBoardMember(boardId, id), onSuccess: invalidate });
  const error = invite.error ?? change.error ?? changePermissions.error ?? remove.error ?? query.error;
  const canInvite = mode === 'email' ? email.includes('@') : mode === 'group' ? Boolean(groupId) : Boolean(selected.length);
  const busy = invite.isPending || change.isPending || changePermissions.isPending || remove.isPending;

  return <AppSheet title="Travelers" subtitle="Invite people and manage access" onClose={onClose} expanded>
    {manage && <TripPanel>
      <AppSelect label="Invite to trip" value={mode} disabled={busy}
        options={(Object.keys(modes) as (keyof typeof modes)[]).map((value) => ({ value, label: modes[value] }))}
        onChange={(value) => { setMode(value); setFeedback(''); invite.reset(); }} />
      {mode === 'people' && <TripMemberPicker selected={selected} onChange={setSelected} label="Find travelers" exclude={new Set(members.map((member) => member.userId))} limit={MAX_GROUP_MEMBERS} />}
      {mode === 'group' && <View style={tripStyles.stack}>
        {groupQuery.isPending && <LoadingSection for="members" />}
        {groupQuery.isError && <PillButton label="Retry groups" compact onPress={() => void groupQuery.refetch()} />}
        {groupQuery.isSuccess && !groups.length && <ThemedText type="small" themeColor="textSecondary">Groups you belong to will appear here.</ThemedText>}
        {groups.length > 0 && <AppSelect label="Choose a group" value={groupId || undefined} disabled={busy}
          options={groups.map((group) => ({ value: group.id, label: conversationName(group, viewerId) }))} onChange={setGroupId} />}
      </View>}
      {mode === 'email' && <TripField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" maxLength={254} />}
      <AppSelect label="Invite as" value={role} options={roleOptions} onChange={setRole} disabled={busy} />
      <PillButton label="Send invitation" loading={invite.isPending} disabled={busy || !canInvite} onPress={() => {
        setFeedback('');
        invite.mutate(mode === 'email' ? { email: email.trim() } : mode === 'group' ? { groupId, role } : { userIds: selected.map((person) => person.id), role });
      }} />
      {feedback ? <ThemedText accessibilityLiveRegion="polite" type="small" themeColor="textSecondary">{feedback}</ThemedText> : null}
    </TripPanel>}
    <TripError>{error?.message}</TripError>
    {query.isPending && <LoadingSection for="members" />}
    {query.isError && <PillButton compact label="Retry travelers" onPress={() => void query.refetch()} />}
    {members.map((member) => {
      const allowed = manage && member.userId !== creatorId && (creator || member.role !== 'OWNER');
      return <TripPanel key={member.userId}>
        <View style={tripStyles.row}>
          <Avatar uri={member.user.avatarUrl} name={member.user.name} size={36} />
          <View style={tripStyles.grow}>
            <ThemedText type="smallBold" numberOfLines={1}>{member.user.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{BOARD_ROLE_LABELS[member.role]}</ThemedText>
          </View>
          {allowed && <PillButton compact variant="ghost" label={managing === member.userId ? 'Done' : 'Manage'} onPress={() => setManaging((id) => id === member.userId ? undefined : member.userId)} />}
        </View>
        {allowed && managing === member.userId && <View style={tripStyles.stack}>
          <AppSelect label="Role" value={member.role} options={creator ? adminRoleOptions : roleOptions} disabled={busy}
            onChange={(value) => { remove.reset(); change.mutate({ id: member.userId, role: value }); }} />
          {member.role !== 'OWNER' && <AppSelect label="Board editing" disabled={busy}
            value={member.permissions.editBoardContentOverride === null ? 'default' : member.permissions.editBoardContentOverride ? 'allow' : 'restrict'}
            options={[
              { value: 'default', label: 'Use role default' },
              { value: 'allow', label: 'Allow editing' },
              { value: 'restrict', label: 'Restrict editing' },
            ]}
            onChange={(value) => changePermissions.mutate({ id: member.userId, editBoardContent: value === 'default' ? null : value === 'allow' })}
          />}
          <PillButton compact variant="ghost" label="Remove" disabled={busy} onPress={() => setRemoving({ id: member.userId, name: member.user.name })} />
        </View>}
      </TripPanel>;
    })}
    <ConfirmDialog
      visible={removing !== null}
      title="Remove traveler?"
      message={removing ? `${removing.name} will lose access to the trip chat.` : undefined}
      confirmLabel="Remove"
      destructive
      onConfirm={() => {
        if (!removing) return;
        change.reset();
        remove.mutate(removing.id);
        setRemoving(null);
      }}
      onClose={() => setRemoving(null)}
    />
  </AppSheet>;
}
