import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AppSheet } from '@/components/ui/app-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { TripError, TripField, TripPanel, tripStyles } from '@/components/board/workspace-controls';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { BoardAnnouncement } from '@/lib/types';

type AnnouncementChange =
  | { kind: 'create'; title: string; content: string; notifyMembers: boolean }
  | { kind: 'update'; id: string; title?: string; content?: string; pinned?: boolean }
  | { kind: 'delete'; id: string }
  | { kind: 'read'; id: string };

export function BoardAnnouncementsSheet({ boardId, viewerId, editable, completed, onClose }: {
  boardId: string;
  viewerId: string;
  editable: boolean;
  completed: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [notifyMembers, setNotifyMembers] = useState(true);
  const [editing, setEditing] = useState<{ id: string; title: string; content: string } | null>(null);
  const key = useMemo(() => queryKeys.boardAnnouncements(boardId), [boardId]);
  const query = useQuery({ queryKey: key, queryFn: () => api.getBoardAnnouncements(boardId), enabled: Boolean(boardId && viewerId) });
  const mutation = useMutation({
    mutationFn: async (change: AnnouncementChange): Promise<void> => {
      switch (change.kind) {
        case 'create': await api.createBoardAnnouncement(boardId, change); break;
        case 'update': await api.updateBoardAnnouncement(boardId, change.id, { title: change.title, content: change.content, pinned: change.pinned }); break;
        case 'delete': await api.deleteBoardAnnouncement(boardId, change.id); break;
        case 'read': await api.markBoardAnnouncementRead(boardId, change.id); break;
      }
    },
    onSuccess: async (_, change) => {
      if (change.kind === 'create') { setTitle(''); setContent(''); }
      if (change.kind === 'update' && change.title !== undefined) setEditing(null);
      await client.invalidateQueries({ queryKey: key });
      if (change.kind === 'create' && change.notifyMembers) {
        await Promise.all([
          client.invalidateQueries({ queryKey: queryKeys.notifications() }),
          client.invalidateQueries({ queryKey: queryKeys.unreadNotifications() }),
        ]);
      }
    },
  });
  const announcements = query.data ?? [];
  const canManage = editable && !completed;
  const error = query.error ?? mutation.error;

  const remove = (announcement: BoardAnnouncement) => Alert.alert(
    'Delete announcement?',
    `“${announcement.title}” will be removed for everyone on this board.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => mutation.mutate({ kind: 'delete', id: announcement.id }) },
    ],
  );

  return <AppSheet title="Announcements" onClose={onClose} expanded>
    <ThemedText type="small" themeColor="textSecondary">Important updates for everyone planning this board.</ThemedText>
    {completed ? <TripPanel><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></TripPanel> : null}
    {canManage ? <TripPanel>
      <ThemedText type="smallBold">Post an update</ThemedText>
      <TripField label="Title" value={title} onChangeText={setTitle} maxLength={120} placeholder="A quick update for the group" />
      <TripField label="Message" value={content} onChangeText={setContent} maxLength={8000} multiline placeholder="Share a useful update with everyone on this board." />
      <Chip label={notifyMembers ? 'Notify members' : 'Post quietly'} active={notifyMembers} onPress={() => setNotifyMembers((value) => !value)} disabled={mutation.isPending} />
      <PillButton label="Post announcement" loading={mutation.isPending && mutation.variables?.kind === 'create'} disabled={!title.trim() || !content.trim() || mutation.isPending} onPress={() => mutation.mutate({ kind: 'create', title: title.trim(), content: content.trim(), notifyMembers })} />
    </TripPanel> : null}
    {error ? <TripError>{error.message}</TripError> : null}
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry announcements" onPress={() => void query.refetch()} /> : null}
    {!query.isPending && query.isSuccess && announcements.length === 0 ? <TripPanel>
      <ThemedText type="smallBold">No announcements yet</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">Post a note when the whole group needs to know something.</ThemedText>
    </TripPanel> : null}
    {announcements.map((announcement) => <TripPanel key={announcement.id}>
      {editing?.id === announcement.id ? <>
        <TripField label="Title" value={editing.title} onChangeText={(value) => setEditing({ ...editing, title: value })} maxLength={120} />
        <TripField label="Message" value={editing.content} onChangeText={(value) => setEditing({ ...editing, content: value })} maxLength={8000} multiline />
        <View style={tripStyles.wrap}>
          <PillButton compact label="Save" loading={mutation.isPending} disabled={!editing.title.trim() || !editing.content.trim()} onPress={() => mutation.mutate({ kind: 'update', id: editing.id, title: editing.title.trim(), content: editing.content.trim() })} />
          <PillButton compact variant="secondary" label="Cancel" disabled={mutation.isPending} onPress={() => setEditing(null)} />
        </View>
      </> : <>
        <View style={tripStyles.row}>
          <View style={tripStyles.grow}>
            <ThemedText type="smallBold">{announcement.pinned ? '📌 ' : ''}{announcement.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{announcement.author.name} · {new Date(announcement.createdAt).toLocaleDateString()}</ThemedText>
          </View>
          {canManage ? <IconButton icon="ellipsis-horizontal" label={`Manage ${announcement.title}`} size={40} onPress={() => Alert.alert(announcement.title, 'Choose an announcement action.', [
            { text: 'Edit', onPress: () => setEditing({ id: announcement.id, title: announcement.title, content: announcement.content }) },
            { text: announcement.pinned ? 'Unpin' : 'Pin', onPress: () => mutation.mutate({ kind: 'update', id: announcement.id, pinned: !announcement.pinned }) },
            { text: 'Delete', style: 'destructive', onPress: () => remove(announcement) },
            { text: 'Cancel', style: 'cancel' },
          ])} /> : null}
        </View>
        <ThemedText type="small">{announcement.content}</ThemedText>
        <View style={tripStyles.split}>
          <ThemedText type="small" themeColor="textSecondary">Read by {announcement.readCount}</ThemedText>
          {!announcement.readAt ? <PillButton compact variant="ghost" label="Mark read" disabled={mutation.isPending} onPress={() => mutation.mutate({ kind: 'read', id: announcement.id })} /> : <ThemedText type="small" themeColor="textSecondary">Read</ThemedText>}
        </View>
      </>}
    </TripPanel>)}
  </AppSheet>;
}
