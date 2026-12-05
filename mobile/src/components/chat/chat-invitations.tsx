import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BOARD_ROLE_LABELS, MAX_GROUP_MEMBERS, type CollaborationInvitation } from '@travel-board/shared';
import { TripMemberPicker } from '@/components/board/trip-pickers';
import { TripError, TripPanel, tripStyles } from '@/components/board/workspace-controls';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { collaborationApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { SearchUser } from '@/lib/types';

export function ChatInvitations() {
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const key = queryKeys.invitations();
  const query = useQuery({ queryKey: key, queryFn: collaborationApi.invitations, refetchInterval: 30_000 });
  const invitations = query.data ?? [];
  const response = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => collaborationApi.respond(id, accept),
    onSuccess: (joined, { id }) => {
      client.setQueryData<CollaborationInvitation[]>(key, (current) => current?.filter((invite) => invite.id !== id));
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: queryKeys.conversations() });
      if (joined.boardId) {
        void client.invalidateQueries({ queryKey: queryKeys.boards.mine() });
        setOpen(false);
        router.push(`/board/${joined.boardId}`);
      }
      if (joined.conversationId) { setOpen(false); router.push(`/chat/${joined.conversationId}`); }
    },
    onError: () => void client.invalidateQueries({ queryKey: key }),
  });
  const count = invitations.length;
  return <>
    <PillButton compact variant="ghost" label={count ? `Invitations (${count})` : 'Invitations'} onPress={() => { response.reset(); setOpen(true); void query.refetch(); }} />
    {open && <AppSheet title="Invitations" onClose={() => setOpen(false)}>
      {query.isPending && <LoadingSection for="members" />}
      {query.isError && <PillButton label="Retry invitations" compact onPress={() => void query.refetch()} />}
      <TripError>{response.error?.message}</TripError>
      {query.isSuccess && !count && <ThemedText type="small" themeColor="textSecondary">No pending invitations.</ThemedText>}
      {invitations.map((invite) => <TripPanel key={invite.id}>
        <ThemedText type="smallBold">{invite.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{invite.inviterName} invited you {invite.role ? `as a ${BOARD_ROLE_LABELS[invite.role]}` : 'to join this group'}.</ThemedText>
        <View style={tripStyles.wrap}>
          <PillButton compact label="Accept" disabled={response.isPending} onPress={() => response.mutate({ id: invite.id, accept: true })} />
          <PillButton compact variant="ghost" label="Decline" disabled={response.isPending} onPress={() => response.mutate({ id: invite.id, accept: false })} />
        </View>
      </TripPanel>)}
    </AppSheet>}
  </>;
}

export function GroupInviteSheet({ conversationId, memberIds, onClose }: { conversationId: string; memberIds: string[]; onClose: () => void }) {
  const [selected, setSelected] = useState<SearchUser[]>([]);
  const invite = useMutation({
    mutationFn: () => collaborationApi.inviteToGroup(conversationId, selected.map((person) => person.id)),
    onSuccess: () => setSelected([]),
  });
  const remaining = Math.max(0, MAX_GROUP_MEMBERS - memberIds.length);
  return <AppSheet title="Invite group members" onClose={onClose} expanded>
    {remaining ? <TripMemberPicker label="Find people" selected={selected} onChange={setSelected} limit={remaining} exclude={new Set(memberIds)} />
      : <ThemedText type="small" themeColor="textSecondary">This group has reached its member limit.</ThemedText>}
    <PillButton label="Send invitations" loading={invite.isPending} disabled={!selected.length} onPress={() => invite.mutate()} />
    {invite.data && <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">{invite.data.invitedCount ? `${invite.data.invitedCount} sent.` : 'Everyone selected already has an invitation or is in this group.'}</ThemedText>}
    <TripError>{invite.error?.message}</TripError>
  </AppSheet>;
}
