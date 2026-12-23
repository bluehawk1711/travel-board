import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppSheet } from '@/components/ui/app-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { AppSelect } from '@/components/ui/app-select';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { TripError, TripField, TripPanel, tripStyles } from '@/components/board/workspace-controls';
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
  return <ThemedText type="small">{parts.map((part, index) => {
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
  const client = useQueryClient();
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
      if (submitted.id) setSavedSignature(noteSignature(submitted));
      else { setDraft(emptyDraft()); setSavedSignature(''); }
      await client.invalidateQueries({ queryKey: queryKeys.boardNotes(boardId) });
    },
  });
  const remove = useMutation({
    mutationFn: (note: BoardNote) => api.deleteBoardNote(boardId, note.id),
    onSuccess: (_, note) => {
      if (draft.id === note.id) { setDraft(emptyDraft()); setSavedSignature(''); }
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
  }

  function deleteNote(note: BoardNote) {
    Alert.alert('Delete note?', `“${note.title}” will be removed from this board.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(note) },
    ]);
  }

  return <AppSheet title="Board notes" onClose={onClose} expanded>
    <ThemedText type="small" themeColor="textSecondary">Keep practical details with the board. Personal notes are visible only to you.</ThemedText>
    {completed ? <TripPanel><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></TripPanel> : <TripPanel>
      <ThemedText type="smallBold">{draft.id ? 'Edit note' : 'Write a note'}</ThemedText>
      {draft.id ? <ThemedText type="small" themeColor="textSecondary">Changes save automatically after you pause typing.</ThemedText> : null}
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
        <PillButton label={draft.id ? 'Save changes' : 'Add note'} loading={mutation.isPending} disabled={!draft.title.trim() || !draft.content.trim() || mutation.isPending || (draft.visibility === 'SHARED' && !editable)} onPress={() => mutation.mutate(draft)} />
        {draft.id ? <PillButton variant="secondary" label="Done" disabled={mutation.isPending || noteSignature(draft) !== savedSignature} onPress={() => { setDraft(emptyDraft()); setSavedSignature(''); }} /> : null}
      </View>
    </TripPanel>}
    <TripError>{error?.message}</TripError>
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry notes" onPress={() => void query.refetch()} /> : null}
    {!query.isPending && query.isSuccess && notes.length === 0 ? <TripPanel>
      <ThemedText type="smallBold">No notes yet</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">Add a detail for everyone, or keep a reminder private.</ThemedText>
    </TripPanel> : null}
    {notes.map((note) => {
      const canManage = !completed && (note.visibility === 'SHARED' ? editable : note.createdBy === viewerId);
      const editing = draft.id === note.id;
      const association = [note.placeTitle, note.dayTitle].filter(Boolean).join(' · ') || 'Not linked to a place or day';
      return <TripPanel key={note.id}>
        {editing ? <ThemedText type="small" themeColor="textSecondary">Use the editor above to change this note.</ThemedText> : <>
          <View style={tripStyles.row}>
            <View style={tripStyles.grow}>
              <ThemedText type="smallBold">{note.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{note.visibility === 'SHARED' ? 'Shared with board' : 'Personal'} · {note.author.name}</ThemedText>
            </View>
            {canManage ? <IconButton icon="ellipsis-horizontal" label={`Manage ${note.title}`} size={40} onPress={() => Alert.alert(note.title, 'Choose a note action.', [
              { text: 'Edit', onPress: () => edit(note) },
              { text: 'Delete', style: 'destructive', onPress: () => deleteNote(note) },
              { text: 'Cancel', style: 'cancel' },
            ])} /> : null}
          </View>
          <NoteContent value={note.content} />
          <ThemedText type="small" themeColor="textSecondary">{association}</ThemedText>
        </>}
      </TripPanel>;
    })}
  </AppSheet>;
}
