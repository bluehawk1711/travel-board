"use client";

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { queryKeys } from '@/lib/queries';
import {
  createBoardAnnouncement,
  deleteBoardAnnouncement,
  fetchBoardAnnouncements,
  markBoardAnnouncementRead,
  updateBoardAnnouncement,
} from '@/lib/board-announcements';
import type { BoardAnnouncement } from '@/lib/types';

type EditDraft = { id: string; title: string; content: string };
type AnnouncementAction =
  | { kind: 'create'; title: string; content: string; notifyMembers: boolean }
  | { kind: 'update'; id: string; title?: string; content?: string; pinned?: boolean }
  | { kind: 'delete'; id: string }
  | { kind: 'read'; id: string };

function announcementDate(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function BoardAnnouncements({
  boardId,
  viewerId,
  editable,
  completed,
  open,
  onOpenChange,
}: {
  boardId: string;
  viewerId?: string;
  editable: boolean;
  completed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [notifyMembers, setNotifyMembers] = useState(true);
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const key = useMemo(() => queryKeys.boardAnnouncements(boardId), [boardId]);
  const query = useQuery({ queryKey: key, queryFn: () => fetchBoardAnnouncements(boardId), enabled: Boolean(viewerId) });
  const mutation = useMutation({
    mutationFn: async (action: AnnouncementAction): Promise<void> => {
      switch (action.kind) {
        case 'create': await createBoardAnnouncement(boardId, action); break;
        case 'update': await updateBoardAnnouncement(boardId, action.id, { title: action.title, content: action.content, pinned: action.pinned }); break;
        case 'delete': await deleteBoardAnnouncement(boardId, action.id); break;
        case 'read': await markBoardAnnouncementRead(boardId, action.id); break;
      }
    },
    onSuccess: async (_, action) => {
      if (action.kind === 'create') { setTitle(''); setContent(''); }
      if (action.kind === 'update' && action.title !== undefined) setEditing(null);
      await client.invalidateQueries({ queryKey: key });
      if (action.kind === 'create' && action.notifyMembers) {
        await Promise.all([
          client.invalidateQueries({ queryKey: queryKeys.notifications }),
          client.invalidateQueries({ queryKey: queryKeys.unreadNotifications }),
        ]);
      }
    },
  });
  const announcements = query.data ?? [];
  const pinned = announcements.find((announcement) => announcement.pinned);
  const canManage = editable && !completed;

  function remove(announcement: BoardAnnouncement) {
    if (window.confirm(`Delete “${announcement.title}”?`)) {
      mutation.mutate({ kind: 'delete', id: announcement.id });
    }
  }

  function card(announcement: BoardAnnouncement) {
    const ownEdit = editing?.id === announcement.id;
    return <article key={announcement.id} className="space-y-3 rounded-2xl border bg-card p-4">
      {ownEdit ? <div className="space-y-3">
        <div className="space-y-1.5"><Label htmlFor={`announcement-title-${announcement.id}`}>Title</Label>
          <Input id={`announcement-title-${announcement.id}`} maxLength={120} value={editing.title} onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor={`announcement-content-${announcement.id}`}>Announcement</Label>
          <Textarea id={`announcement-content-${announcement.id}`} maxLength={8000} rows={5} value={editing.content} onChange={(event) => setEditing({ ...editing, content: event.target.value })} /></div>
        <div className="flex gap-2"><Button size="sm" disabled={!editing.title.trim() || !editing.content.trim() || mutation.isPending} onClick={() => mutation.mutate({ kind: 'update', id: editing.id, title: editing.title.trim(), content: editing.content.trim() })}>Save changes</Button>
          <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => setEditing(null)}>Cancel</Button></div>
      </div> : <>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{announcement.title}</h3>
            {announcement.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"><Pin className="size-3" /> Pinned</span>}
          </div>
            <p className="mt-1 text-xs text-muted-foreground">{announcement.author.name} · {announcementDate(announcement.createdAt)}</p>
          </div>
          {canManage && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${announcement.title}`} disabled={mutation.isPending} onClick={() => remove(announcement)}><Trash2 /></Button>}
        </div>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{announcement.content}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-xs text-muted-foreground">{announcement.readCount} {announcement.readCount === 1 ? 'traveler has' : 'travelers have'} read this</p>
          <div className="flex flex-wrap gap-2">
            {!announcement.readAt && <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate({ kind: 'read', id: announcement.id })}>Mark as read</Button>}
            {canManage && <>
              <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => setEditing({ id: announcement.id, title: announcement.title, content: announcement.content })}>Edit</Button>
              <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate({ kind: 'update', id: announcement.id, pinned: !announcement.pinned })}>
                {announcement.pinned ? <><PinOff /> Unpin</> : <><Pin /> Pin</>}
              </Button>
            </>}
          </div>
        </div>
      </>}
    </article>;
  }

  return <>
    {pinned && <section className="mb-4 rounded-2xl border border-primary/20 bg-primary/5 p-4" aria-label="Pinned announcement">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><Pin className="size-3.5" /> Board update</div>
      <h2 className="mt-1 font-semibold">{pinned.title}</h2>
      <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{pinned.content}</p>
      <Button type="button" variant="link" className="h-auto px-0 pt-2" onClick={() => onOpenChange(true)}>Read announcement</Button>
    </section>}
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full max-w-2xl flex-col gap-0 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2"><Megaphone className="size-5" /> Board announcements</SheetTitle>
          <SheetDescription>Important updates for everyone planning this board.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {completed && <p className="rounded-xl border bg-muted/50 p-3 text-sm text-muted-foreground">This board is complete. Announcements are read-only.</p>}
          {canManage && <form className="space-y-3 rounded-2xl border p-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate({ kind: 'create', title: title.trim(), content: content.trim(), notifyMembers }); }}>
            <div className="space-y-1.5"><Label htmlFor={`announcement-new-title-${boardId}`}>Title</Label>
              <Input id={`announcement-new-title-${boardId}`} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A quick update for the group" /></div>
            <div className="space-y-1.5"><Label htmlFor={`announcement-new-content-${boardId}`}>Message</Label>
              <Textarea id={`announcement-new-content-${boardId}`} maxLength={8000} rows={4} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Share a useful update with everyone on this board." /></div>
            <Button type="button" size="sm" variant="outline" aria-pressed={notifyMembers} onClick={() => setNotifyMembers((value) => !value)}>
              {notifyMembers ? '✓ Notify members' : 'Do not notify members'}
            </Button>
            <Button type="submit" disabled={!title.trim() || !content.trim() || mutation.isPending}><Plus /> Post announcement</Button>
          </form>}
          {query.isPending && <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading announcements…</p>}
          {query.isError && <div className="rounded-xl border border-destructive/30 p-4 text-sm"><p role="alert" className="text-destructive">{query.error.message}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Try again</Button></div>}
          {mutation.error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{mutation.error.message}</p>}
          {announcements.map(card)}
          {query.isSuccess && announcements.length === 0 && <div className="rounded-2xl border border-dashed px-5 py-10 text-center">
            <Megaphone className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="font-semibold">No announcements yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Post a note when the whole group needs to know something.</p>
          </div>}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}
