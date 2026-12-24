import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnchoredMenu } from '@/components/ui/anchored-menu';
import { AppSheet } from '@/components/ui/app-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LoadingSection } from '@/components/ui/loading-section';
import { AppSelect } from '@/components/ui/app-select';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { TripError, TripField, tripStyles } from '@/components/board/workspace-controls';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { BoardNote, BoardNoteVisibility } from '@/lib/types';
import type { BoardSection } from '@/lib/board-types';

type NoteDraft = {
  id?: string;
  title: string;
  content: string;
  visibility: BoardNoteVisibility;
  relatedItemId: string | null;
  sectionId: string | null;
};

const emptyDraft = (): NoteDraft => ({ id: undefined, title: '', content: '', visibility: 'SHARED', relatedItemId: null, sectionId: null });

function noteSignature(note: NoteDraft) {
  return JSON.stringify([note.title, note.content, note.relatedItemId, note.sectionId]);
}

function NoteContent({ value }: { value: string }) {
  const parts = value.split(/(https?:\/\/[^\s]+)/g);
  return <ThemedText type="small" style={styles.noteContent}>{parts.map((part, index) => {
    if (!/^https?:\/\//i.test(part)) return part;
    try {
      const url = new URL(part);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return part;
      return <ThemedText key={index} type="small" themeColor="primary" accessibilityRole="link" onPress={() => void Linking.openURL(url.href)} style={{ textDecorationLine: 'underline' }}>{part}</ThemedText>;
    } catch {
      return part;
    }
  })}</ThemedText>;
}

export function BoardNotesSheet({ boardId, viewerId, sections, editable, completed, initialItemId, onClose }: {
  boardId: string;
  viewerId: string;
  sections: BoardSection[];
  editable: boolean;
  completed: boolean;
  initialItemId?: string | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [formOpen, setFormOpen] = useState(Boolean(initialItemId));
  const [deleting, setDeleting] = useState<BoardNote | null>(null);
  const [draft, setDraft] = useState<NoteDraft>(() => {
    if (!initialItemId) return emptyDraft();
    const item = sections.flatMap((section) => section.items).find((entry) => entry.id === initialItemId);
    return { ...emptyDraft(), relatedItemId: item?.id ?? null, sectionId: item?.sectionId ?? null };
  });
  const [savedSignature, setSavedSignature] = useState('');
  const lastAttemptedSignature = useRef('');
  const key = useMemo(() => queryKeys.boardNotes(boardId, viewerId), [boardId, viewerId]);
  const query = useQuery({ queryKey: key, queryFn: () => api.getBoardNotes(boardId) });
  const mutation = useMutation({
    mutationFn: async (note: NoteDraft): Promise<BoardNote> => note.id
      ? api.updateBoardNote(boardId, note.id, {
          title: note.title.trim(), content: note.content.trim(),
          relatedItemId: note.relatedItemId, sectionId: note.sectionId,
        })
      : api.createBoardNote(boardId, {
          title: note.title.trim(), content: note.content.trim(), visibility: note.visibility,
          relatedItemId: note.relatedItemId, sectionId: note.sectionId,
        }),
    onSuccess: async (_, submitted) => {
      if (submitted.id) { setSavedSignature(noteSignature(submitted)); }
      else { setDraft(emptyDraft()); setSavedSignature(''); setFormOpen(false); }
      await client.invalidateQueries({ queryKey: queryKeys.boardNotes(boardId) });
    },
  });
  const remove = useMutation({
    mutationFn: (note: BoardNote) => api.deleteBoardNote(boardId, note.id),
    onSuccess: (_, note) => {
      if (draft.id === note.id) { setDraft(emptyDraft()); setSavedSignature(''); setFormOpen(false); }
      return client.invalidateQueries({ queryKey: queryKeys.boardNotes(boardId) });
    },
  });
  const notes = query.data ?? [];
  const items = sections.flatMap((section) => section.items.map((item) => ({ id: item.id, title: item.title, sectionId: section.id })));
  const error = query.error ?? mutation.error ?? remove.error;
  const { mutate: saveNote, isPending: savingNote } = mutation;
  useEffect(() => {
    if (!draft.id || completed || savingNote || !draft.title.trim() || !draft.content.trim()) return;
    if (draft.visibility === 'SHARED' && !editable) return;
    const signature = noteSignature(draft);
    if (signature === savedSignature || signature === lastAttemptedSignature.current) return;
    const timer = setTimeout(() => {
      lastAttemptedSignature.current = signature;
      saveNote(draft);
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, completed, editable, savingNote, saveNote, savedSignature]);

  function edit(note: BoardNote) {
    const next = { id: note.id, title: note.title, content: note.content, visibility: note.visibility,
      relatedItemId: note.relatedItemId, sectionId: note.sectionId };
    const signature = noteSignature(next);
    setSavedSignature(signature);
    lastAttemptedSignature.current = signature;
    setDraft(next);
    setFormOpen(true);
  }

  const editingNote = Boolean(draft.id);

  return <AppSheet title="Board notes" subtitle="Keep practical details with the board. Personal notes are only visible to you." onClose={onClose} expanded>
    {completed ? <View style={[styles.notice, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></View> : null}
    <TripError>{error?.message}</TripError>
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry notes" onPress={() => void query.refetch()} /> : null}
    {!query.isPending && query.isSuccess && notes.length === 0 ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={[styles.iconBox, { backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="document-text-outline" size={19} color={theme.text} />
        </View>
        <ThemedText type="smallBold">No notes yet</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">Add a detail for everyone, or keep a reminder private.</ThemedText>
      </View>
    ) : null}
    {notes.map((note) => {
      const canManage = !completed && (note.visibility === 'SHARED' ? editable : note.createdBy === viewerId);
      const editing = draft.id === note.id;
      const association = [note.placeTitle, note.dayTitle].filter(Boolean).join(' · ') || null;
      const actions = canManage ? [
        { key: 'edit', label: 'Edit note', onPress: () => edit(note) },
        { key: 'delete', label: 'Delete note', danger: true, onPress: () => setDeleting(note) },
      ] : [];
      return <View key={note.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        {editing ? (
          <View style={styles.editingHint}>
            <Ionicons name="create-outline" size={16} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">Editing this note in the editor below. Changes save automatically.</ThemedText>
          </View>
        ) : <>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name={note.visibility === 'SHARED' ? 'document-text-outline' : 'lock-closed-outline'} size={18} color={theme.text} />
            </View>
            <View style={tripStyles.grow}>
              <View style={styles.titleRow}>
                <ThemedText type="smallBold" style={styles.cardTitleText} numberOfLines={2}>{note.title}</ThemedText>
                <View style={[styles.visibilityPill, { backgroundColor: theme.backgroundElement }]}>
                  <Ionicons name={note.visibility === 'SHARED' ? 'people' : 'lock-closed'} size={11} color={theme.textSecondary} />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.visibilityText}>{note.visibility === 'SHARED' ? 'Shared' : 'Personal'}</ThemedText>
                </View>
              </View>
              <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>{note.author.name}</ThemedText>
            </View>
            {canManage ? <AnchoredMenu label={`Options for ${note.title}`} actions={actions} size={32} iconSize={18} variant="plain" /> : null}
          </View>
          <NoteContent value={note.content} />
          {association ? (
            <View style={styles.associationRow}>
              <Ionicons name="link-outline" size={13} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>{association}</ThemedText>
            </View>
          ) : null}
        </>}
      </View>;
    })}
    {!completed && !formOpen && !draft.id ? (
      <PillButton
        label="Add note"
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="add" size={18} color={theme.onAccent} />}
        onPress={() => setFormOpen(true)}
        style={styles.fullButton}
      />
    ) : null}
    {!completed && formOpen ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={styles.formHeader}>
          <ThemedText style={[styles.cardTitle, { color: theme.text }]}>{editingNote ? 'Edit note' : 'Write a note'}</ThemedText>
          {editingNote ? (
            <View style={[styles.autoSavePill, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="cloud-done-outline" size={12} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.autoSaveText}>{savingNote ? 'Saving…' : 'Auto-save'}</ThemedText>
            </View>
          ) : null}
        </View>
        {editingNote ? <ThemedText type="small" themeColor="textSecondary">Changes save automatically after you pause typing.</ThemedText> : null}
        <TripField label="Title" value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} maxLength={120} placeholder="e.g. Check-in details" />
        <TripField label="Note" value={draft.content} onChangeText={(content) => setDraft({ ...draft, content })} maxLength={10000} multiline placeholder="Add logistics, links, reminders, or other details." />
        {!draft.id ? <View style={tripStyles.field}>
          <AppSelect label="Visibility" value={draft.visibility} disabled={mutation.isPending}
            options={[{ value: 'SHARED', label: 'Shared with board', disabled: !editable }, { value: 'PRIVATE', label: 'Personal note' }]}
            onChange={(visibility) => setDraft({ ...draft, visibility })} />
          {!editable ? <ThemedText type="small" themeColor="textSecondary">Only editors can add shared notes.</ThemedText> : null}
        </View> : null}
        <AppSelect label="Link to a day" value={draft.sectionId ?? 'none'} disabled={mutation.isPending}
          options={[{ value: 'none', label: 'No day' }, ...sections.map((section) => ({ value: section.id, label: section.title }))]}
          onChange={(value) => {
            const sectionId = value === 'none' ? null : value;
            const item = items.find((entry) => entry.id === draft.relatedItemId);
            setDraft({ ...draft, sectionId, relatedItemId: item?.sectionId === sectionId ? item.id : null });
          }} />
        <AppSelect label="Link to a place" value={draft.relatedItemId ?? 'none'} disabled={mutation.isPending}
          options={[{ value: 'none', label: 'No place' }, ...items.map((item) => ({ value: item.id, label: item.title }))]}
          onChange={(value) => {
            const item = items.find((entry) => entry.id === value);
            setDraft({ ...draft, relatedItemId: item?.id ?? null, sectionId: item?.sectionId ?? draft.sectionId });
          }} />
        <View style={tripStyles.wrap}>
          {!draft.id ? <PillButton compact variant="secondary" label="Cancel" disabled={mutation.isPending} onPress={() => { setDraft(emptyDraft()); setSavedSignature(''); setFormOpen(false); }} /> : null}
          <PillButton
            compact={editingNote}
            label={draft.id ? (savingNote ? 'Saving…' : 'Done') : 'Add note'}
            backgroundColor={draft.id ? undefined : theme.accent}
            variant={draft.id ? 'secondary' : 'primary'}
            loading={mutation.isPending && !draft.id}
            disabled={!draft.title.trim() || !draft.content.trim() || mutation.isPending || (draft.visibility === 'SHARED' && !editable) || Boolean(draft.id && noteSignature(draft) !== savedSignature)}
            onPress={() => {
              if (draft.id) { setDraft(emptyDraft()); setSavedSignature(''); setFormOpen(false); }
              else mutation.mutate(draft);
            }}
          />
        </View>
      </View>
    ) : null}
    <ConfirmDialog
      visible={deleting !== null}
      title="Delete note?"
      message={deleting ? `“${deleting.title}” will be removed from this board.` : undefined}
      confirmLabel="Delete"
      destructive
      loading={remove.isPending}
      onConfirm={() => { if (deleting) { remove.mutate(deleting); setDeleting(null); } }}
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
  visibilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  visibilityText: { fontSize: 11, lineHeight: 14 },
  metaText: { fontSize: 11, lineHeight: 15 },
  noteContent: { lineHeight: 20 },
  associationRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  editingHint: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  autoSavePill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  autoSaveText: { fontSize: 11, lineHeight: 14 },
  fullButton: { width: '100%' },
});
