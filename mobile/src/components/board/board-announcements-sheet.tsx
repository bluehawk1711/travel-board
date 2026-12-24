import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Avatar } from '@/components/avatar';
import { AppSheet } from '@/components/ui/app-sheet';
import { AnchoredMenu } from '@/components/ui/anchored-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { TripError, TripField, tripStyles } from '@/components/board/workspace-controls';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { BoardAnnouncement } from '@/lib/types';

type AnnouncementChange =
  | { kind: 'create'; title: string; content: string; notifyMembers: boolean }
  | { kind: 'update'; id: string; title?: string; content?: string; pinned?: boolean }
  | { kind: 'delete'; id: string }
  | { kind: 'read'; id: string };

export function BoardAnnouncementsSheet({ boardId, viewerId, editable, completed, startWithForm = false, onClose }: {
  boardId: string;
  viewerId: string;
  editable: boolean;
  completed: boolean;
  startWithForm?: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [notifyMembers, setNotifyMembers] = useState(true);
  const [formOpen, setFormOpen] = useState(startWithForm);
  const [editing, setEditing] = useState<{ id: string; title: string; content: string } | null>(null);
  const [deleting, setDeleting] = useState<BoardAnnouncement | null>(null);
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
      if (change.kind === 'create') { setTitle(''); setContent(''); setFormOpen(false); }
      if (change.kind === 'update' && change.title !== undefined) setEditing(null);
      if (change.kind === 'delete') setDeleting(null);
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

  return <AppSheet title="Announcements" subtitle="Important updates for everyone planning this board." onClose={onClose} expanded>
    {completed ? <View style={[styles.notice, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></View> : null}
    {error ? <TripError>{error.message}</TripError> : null}
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry announcements" onPress={() => void query.refetch()} /> : null}
    {!query.isPending && query.isSuccess && announcements.length === 0 ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={[styles.iconBox, { backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="megaphone-outline" size={19} color={theme.text} />
        </View>
        <ThemedText type="smallBold">No announcements yet</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">Post a note when the whole group needs to know something.</ThemedText>
      </View>
    ) : null}
    {announcements.map((announcement) => {
      const created = new Date(announcement.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const actions = canManage ? [
        { key: 'pin', label: announcement.pinned ? 'Unpin announcement' : 'Pin announcement', onPress: () => mutation.mutate({ kind: 'update', id: announcement.id, pinned: !announcement.pinned }) },
        { key: 'edit', label: 'Edit announcement', onPress: () => setEditing({ id: announcement.id, title: announcement.title, content: announcement.content }) },
        { key: 'delete', label: 'Delete announcement', danger: true, onPress: () => setDeleting(announcement) },
      ] : [];
      return <View key={announcement.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        {editing?.id === announcement.id ? <>
          <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Edit announcement</ThemedText>
          <TripField label="Title" value={editing.title} onChangeText={(value) => setEditing({ ...editing, title: value })} maxLength={120} />
          <TripField label="Message" value={editing.content} onChangeText={(value) => setEditing({ ...editing, content: value })} maxLength={8000} multiline />
          <View style={tripStyles.wrap}>
            <PillButton compact variant="secondary" label="Cancel" disabled={mutation.isPending} onPress={() => setEditing(null)} />
            <PillButton compact label="Save changes" backgroundColor={theme.accent} loading={mutation.isPending} disabled={!editing.title.trim() || !editing.content.trim()} onPress={() => mutation.mutate({ kind: 'update', id: editing.id, title: editing.title.trim(), content: editing.content.trim() })} />
          </View>
        </> : <>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="megaphone-outline" size={18} color={theme.text} />
            </View>
            <View style={tripStyles.grow}>
              <View style={styles.titleRow}>
                <ThemedText type="smallBold" style={styles.cardTitleText} numberOfLines={2}>{announcement.title}</ThemedText>
                {announcement.pinned ? (
                  <View style={[styles.pinnedPill, { backgroundColor: theme.accentSoft }]}>
                    <Ionicons name="pin" size={11} color={theme.accent} />
                    <ThemedText type="small" style={[styles.pinnedText, { color: theme.accent }]}>Pinned</ThemedText>
                  </View>
                ) : null}
              </View>
              <View style={styles.metaRow}>
                <Avatar uri={announcement.author.avatarUrl} name={announcement.author.name} size={18} />
                <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>{announcement.author.name} · {created}</ThemedText>
              </View>
            </View>
            {canManage ? <AnchoredMenu label={`Options for ${announcement.title}`} actions={actions} size={32} iconSize={18} variant="plain" /> : null}
          </View>
          <ThemedText type="small" style={styles.content}>{announcement.content}</ThemedText>
          <View style={[styles.cardFooter, { borderTopColor: theme.borderSubtle }]}>
            <ThemedText type="small" themeColor="textSecondary">Read by {announcement.readCount}</ThemedText>
            {!announcement.readAt ? (
              <PillButton compact variant="secondary" label="Mark read" disabled={mutation.isPending} onPress={() => mutation.mutate({ kind: 'read', id: announcement.id })} />
            ) : (
              <View style={styles.readTag}>
                <Ionicons name="checkmark-circle" size={15} color={theme.success} />
                <ThemedText type="small" themeColor="textSecondary">Read</ThemedText>
              </View>
            )}
          </View>
        </>}
      </View>;
    })}
    {canManage && !formOpen ? (
      <PillButton
        label="Add announcement"
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="megaphone-outline" size={17} color={theme.onAccent} />}
        onPress={() => setFormOpen(true)}
        style={styles.fullButton}
      />
    ) : null}
    {canManage && formOpen ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Post an update</ThemedText>
        <TripField label="Title" value={title} onChangeText={setTitle} maxLength={120} placeholder="A quick update for the group" autoFocus />
        <TripField label="Message" value={content} onChangeText={setContent} maxLength={8000} multiline placeholder="Share a useful update with everyone on this board." />
        <View style={tripStyles.wrap}>
          <Chip label={notifyMembers ? 'Notify members' : 'Post quietly'} active={notifyMembers} onPress={() => setNotifyMembers((value) => !value)} disabled={mutation.isPending} />
        </View>
        <View style={tripStyles.wrap}>
          <PillButton compact variant="secondary" label="Cancel" disabled={mutation.isPending} onPress={() => setFormOpen(false)} />
          <PillButton compact label="Post announcement" backgroundColor={theme.accent} loading={mutation.isPending && mutation.variables?.kind === 'create'} disabled={!title.trim() || !content.trim() || mutation.isPending} onPress={() => mutation.mutate({ kind: 'create', title: title.trim(), content: content.trim(), notifyMembers })} />
        </View>
      </View>
    ) : null}
    <ConfirmDialog
      visible={deleting !== null}
      title="Delete announcement?"
      message={deleting ? `“${deleting.title}” will be removed for everyone on this board.` : undefined}
      confirmLabel="Delete"
      destructive
      onConfirm={() => deleting && mutation.mutate({ kind: 'delete', id: deleting.id })}
      onClose={() => setDeleting(null)}
    />
  </AppSheet>;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  notice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    padding: Spacing.three,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  cardTitleText: { fontSize: 15, lineHeight: 20 },
  pinnedPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: Radius.full, paddingHorizontal: 7, paddingVertical: 2 },
  pinnedText: { fontSize: 10, lineHeight: 13 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  metaText: { fontSize: 11, lineHeight: 15 },
  content: { lineHeight: 20 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
  },
  readTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fullButton: { width: '100%' },
});
