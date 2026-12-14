"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, LockKeyhole, MapPin, Plus, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { queryKeys } from '@/lib/queries';
import { createBoardNote, deleteBoardNote, fetchBoardNotes, updateBoardNote } from '@/lib/board-notes';
import type { BoardNote, BoardNoteVisibility } from '@/lib/types';
import type { BoardSection } from '@/lib/board-types';

type NoteDraft = {
  id?: string;
  title: string;
  content: string;
  visibility: BoardNoteVisibility;
  relatedItemId: string;
  sectionId: string;
};

function newDraft(): NoteDraft {
  return { title: '', content: '', visibility: 'SHARED', relatedItemId: '', sectionId: '' };
}

function noteSignature(note: NoteDraft) {
  return JSON.stringify([note.title, note.content, note.relatedItemId, note.sectionId]);
}

function NoteContent({ value }: { value: string }) {
  const parts = value.split(/(https?:\/\/[^\s]+)/g);
  return <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{parts.map((part, index) => {
    if (!/^https?:\/\//i.test(part)) return <span key={index}>{part}</span>;
    try {
      const url = new URL(part);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return <span key={index}>{part}</span>;
      return <a key={index} href={url.href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">{part}</a>;
    } catch {
      return <span key={index}>{part}</span>;
    }
  })}</p>;
}

export function BoardNotes({
  boardId,
  viewerId,
  editable,
  completed,
  sections,
  open,
  onOpenChange,
}: {
  boardId: string;
  viewerId?: string;
  editable: boolean;
  completed: boolean;
  sections: BoardSection[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const key = useMemo(() => queryKeys.boardNotes(boardId, viewerId), [boardId, viewerId]);
  const [savedSignature, setSavedSignature] = useState('');
  const lastAttemptedSignature = useRef('');
  const query = useQuery({ queryKey: key, queryFn: () => fetchBoardNotes(boardId), enabled: Boolean(open && viewerId) });
  const [draft, setDraft] = useState<NoteDraft>(newDraft);
  const notes = query.data ?? [];
  const items = sections.flatMap((section) => section.items.map((item) => ({ ...item, sectionTitle: section.title })));
  const mutation = useMutation({
    mutationFn: async (note: NoteDraft) => {
      const payload = {
        title: note.title.trim(),
        content: note.content.trim(),
        ...(note.relatedItemId ? { relatedItemId: note.relatedItemId } : { relatedItemId: null }),
        ...(note.sectionId ? { sectionId: note.sectionId } : { sectionId: null }),
      };
      return note.id
        ? updateBoardNote(boardId, note.id, payload)
        : createBoardNote(boardId, { ...payload, visibility: note.visibility });
    },
    onSuccess: async (_, submitted) => {
      if (submitted.id) {
        setSavedSignature(noteSignature(submitted));
      } else {
        setDraft(newDraft());
        setSavedSignature('');
      }
      await client.invalidateQueries({ queryKey: queryKeys.boardNotes(boardId) });
    },
  });
  const remove = useMutation({
    mutationFn: (note: BoardNote) => deleteBoardNote(boardId, note.id),
    onSuccess: (_, note) => {
      if (draft.id === note.id) { setDraft(newDraft()); setSavedSignature(''); }
      return client.invalidateQueries({ queryKey: queryKeys.boardNotes(boardId) });
    },
  });
  function beginEdit(note: BoardNote) {
    const next = { id: note.id, title: note.title, content: note.content, visibility: note.visibility,
      relatedItemId: note.relatedItemId ?? '', sectionId: note.sectionId ?? '' };
    const signature = noteSignature(next);
    setSavedSignature(signature);
    lastAttemptedSignature.current = signature;
    setDraft(next);
  }

  useEffect(() => {
    if (!draft.id || completed || mutation.isPending) return;
    const signature = noteSignature(draft);
    if (signature === savedSignature || signature === lastAttemptedSignature.current) return;
    const timer = window.setTimeout(() => {
      lastAttemptedSignature.current = signature;
      mutation.mutate(draft);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [draft, completed, mutation.isPending, mutation.mutate, savedSignature]);

  function association(note: BoardNote) {
    const labels = [note.placeTitle, note.dayTitle].filter(Boolean);
    return labels.length ? labels.join(' · ') : 'Not linked to a place or day';
  }

  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" className="flex w-full max-w-2xl flex-col gap-0 p-0">
      <SheetHeader className="border-b px-5 py-4">
        <SheetTitle className="flex items-center gap-2"><FileText className="size-5" /> Board notes</SheetTitle>
        <SheetDescription>Keep practical details with the board. Personal notes are visible only to you.</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {completed && <p className="rounded-xl border bg-muted/50 p-3 text-sm text-muted-foreground">This board is complete. Notes are read-only.</p>}
        {!completed && <form className="space-y-3 rounded-2xl border p-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate(draft); }}>
        <h3 className="font-semibold">{draft.id ? 'Edit note' : 'Write a note'}</h3>
        {draft.id && <p className="text-xs text-muted-foreground">Changes save automatically after you pause typing.</p>}
          <div className="space-y-1.5"><Label htmlFor={`board-note-title-${boardId}`}>Title</Label>
            <Input id={`board-note-title-${boardId}`} maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="e.g. Check-in details" /></div>
          <div className="space-y-1.5"><Label htmlFor={`board-note-content-${boardId}`}>Note</Label>
            <Textarea id={`board-note-content-${boardId}`} maxLength={10000} rows={4} value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} placeholder="Add logistics, links, reminders, or other details." /></div>
          {!draft.id && <div className="space-y-1.5"><Label htmlFor={`board-note-visibility-${boardId}`}>Visibility</Label>
            <select id={`board-note-visibility-${boardId}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draft.visibility}
              onChange={(event) => setDraft({ ...draft, visibility: event.target.value as BoardNoteVisibility })}>
              <option value="SHARED" disabled={!editable}>Shared with board</option><option value="PRIVATE">Personal note</option>
            </select>
            {!editable && <p className="text-xs text-muted-foreground">Only editors can add shared notes.</p>}
          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium"><span>Place</span>
              <select className="h-10 min-w-0 rounded-md border bg-background px-3 text-sm font-normal" value={draft.relatedItemId}
                onChange={(event) => { const item = items.find((entry) => entry.id === event.target.value); setDraft({ ...draft, relatedItemId: event.target.value, sectionId: item?.sectionId ?? draft.sectionId }); }}>
                <option value="">No place</option>{items.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.sectionTitle}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium"><span>Day</span>
              <select className="h-10 min-w-0 rounded-md border bg-background px-3 text-sm font-normal" value={draft.sectionId}
                onChange={(event) => { const item = items.find((entry) => entry.id === draft.relatedItemId); setDraft({ ...draft, sectionId: event.target.value, relatedItemId: item?.sectionId === event.target.value ? draft.relatedItemId : '' }); }}>
                <option value="">No day</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
              </select>
            </label>
          </div>
          {!draft.id && <p className="flex items-center gap-2 text-xs text-muted-foreground">{draft.visibility === 'SHARED' ? <Users className="size-3.5" /> : <LockKeyhole className="size-3.5" />}
            {draft.visibility === 'SHARED' ? 'Visible to board members' : 'Only you can read this note'}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={!draft.title.trim() || !draft.content.trim() || mutation.isPending || (draft.visibility === 'SHARED' && !editable)}>
              <Plus /> {mutation.isPending ? 'Saving…' : draft.id ? 'Save changes' : 'Add note'}
            </Button>
            {draft.id && <Button type="button" variant="outline" disabled={mutation.isPending || noteSignature(draft) !== savedSignature} onClick={() => { setDraft(newDraft()); setSavedSignature(''); }}>Done</Button>}
          </div>
        </form>}
        {query.isPending && <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading notes…</p>}
        {query.isError && <div className="rounded-xl border border-destructive/30 p-4 text-sm"><p role="alert" className="text-destructive">{query.error.message}</p>
          <Button className="mt-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Try again</Button></div>}
        {(mutation.error || remove.error) && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{(mutation.error || remove.error)?.message}</p>}
        {notes.map((note) => {
          const canManage = !completed && (note.visibility === 'SHARED' ? editable : note.createdBy === viewerId);
          const isEditing = draft.id === note.id;
          return <article key={note.id} className="space-y-3 rounded-2xl border bg-card p-4">
            {isEditing ? <div className="space-y-2 text-xs text-muted-foreground"><p>Update the note above, then save.</p></div> : <>
              <header className="flex items-start justify-between gap-3"><div className="min-w-0">
                <h3 className="flex flex-wrap items-center gap-2 font-semibold">{note.title}
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{note.visibility === 'SHARED' ? <Users className="size-3" /> : <LockKeyhole className="size-3" />}{note.visibility === 'SHARED' ? 'Shared' : 'Personal'}</span>
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">{note.author.name} · Updated {new Date(note.updatedAt).toLocaleDateString()}</p>
              </div>
              {canManage && <div className="flex shrink-0 gap-1"><Button type="button" size="sm" variant="outline" disabled={mutation.isPending || remove.isPending} onClick={() => beginEdit(note)}>Edit</Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${note.title}`} disabled={mutation.isPending || remove.isPending} onClick={() => { if (window.confirm(`Delete “${note.title}”?`)) remove.mutate(note); }}><Trash2 /></Button></div>}
              </header>
              <NoteContent value={note.content} />
              <p className="flex items-center gap-1.5 border-t pt-3 text-xs text-muted-foreground"><MapPin className="size-3.5" />{association(note)}</p>
            </>}
          </article>;
        })}
        {query.isSuccess && notes.length === 0 && <div className="rounded-2xl border border-dashed px-5 py-10 text-center">
          <FileText className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="font-semibold">No notes yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Add a shared detail for everyone, or keep a personal reminder private.</p>
        </div>}
      </div>
    </SheetContent>
  </Sheet>;
}
