"use client";

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ClipboardCheck, LockKeyhole, Plus, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { buildChecklistTemplate, type ExperienceType } from '@travel-board/shared';
import { queryKeys } from '@/lib/queries';
import {
  applyChecklistTemplate,
  createChecklistGroup,
  createChecklistTask,
  deleteChecklistGroup,
  deleteChecklistTask,
  fetchBoardChecklists,
  reorderChecklistGroups,
  reorderChecklistTasks,
  updateChecklistGroup,
  updateChecklistTask,
  type BoardChecklistGroup,
  type BoardChecklistTask,
  type ChecklistTaskPatch,
} from '@/lib/board-checklists';

type MemberOption = { id: string; name: string };
type Change =
  | { kind: 'apply-template'; keys: string[] }
  | { kind: 'create-group'; title: string; visibility: 'SHARED' | 'PRIVATE' }
  | { kind: 'rename-group'; groupId: string; title: string }
  | { kind: 'delete-group'; groupId: string }
  | { kind: 'reorder-groups'; ids: string[] }
  | { kind: 'create-task'; groupId: string; title: string }
  | { kind: 'update-task'; taskId: string; patch: ChecklistTaskPatch }
  | { kind: 'delete-task'; taskId: string }
  | { kind: 'reorder-tasks'; groupId: string; ids: string[] };

function dateInputValue(value: string | null) {
  return value ? value.slice(0, 10) : '';
}

function dateInputToIso(value: string) {
  return value ? `${value}T23:59:59.000Z` : null;
}

export function BoardChecklists({
  boardId,
  viewerId,
  members,
  editable,
  completed,
  experienceType = 'TRIP',
  activityPreferences = [],
  open,
  onOpenChange,
}: {
  boardId: string;
  viewerId?: string;
  members: MemberOption[];
  editable: boolean;
  completed: boolean;
  experienceType?: ExperienceType;
  activityPreferences?: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const [newGroup, setNewGroup] = useState('');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateKeys, setTemplateKeys] = useState<string[]>([]);
  const key = queryKeys.boardChecklists(boardId);
  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchBoardChecklists(boardId),
    enabled: open,
  });
  const mutation = useMutation({
    mutationFn: async (change: Change) => {
      switch (change.kind) {
        case 'apply-template': return applyChecklistTemplate(boardId, change.keys);
        case 'create-group': return createChecklistGroup(boardId, change.title, change.visibility);
        case 'rename-group': return updateChecklistGroup(boardId, change.groupId, change.title);
        case 'delete-group': return deleteChecklistGroup(boardId, change.groupId);
        case 'reorder-groups': return reorderChecklistGroups(boardId, change.ids);
        case 'create-task': return createChecklistTask(boardId, change.groupId, { title: change.title });
        case 'update-task': return updateChecklistTask(boardId, change.taskId, change.patch);
        case 'delete-task': return deleteChecklistTask(boardId, change.taskId);
        case 'reorder-tasks': return reorderChecklistTasks(boardId, change.groupId, change.ids);
      }
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: key }),
  });
  const groups = useMemo(() => query.data ?? [], [query.data]);
  const sharedGroups = useMemo(
    () => groups.filter((group) => group.visibility === 'SHARED'),
    [groups],
  );
  const error = query.error ?? mutation.error;
  const taskCount = groups.reduce((sum, group) => sum + group.tasks.length, 0);
  const completedCount = groups.reduce((sum, group) => sum + group.tasks.filter((task) => task.completed).length, 0);
  const existingTitles = new Set(sharedGroups.map((group) => group.title));
  const templateGroups = buildChecklistTemplate(experienceType, activityPreferences)
    .filter((group) => !existingTitles.has(group.title));

  function openTemplate() {
    setTemplateKeys(templateGroups.map((group) => group.key));
    setTemplateOpen(true);
  }

  function createGroup(visibility: 'SHARED' | 'PRIVATE') {
    if (!newGroup.trim() || completed) return;
    mutation.mutate({ kind: 'create-group', title: newGroup.trim(), visibility });
    setNewGroup('');
  }

  function moveGroup(index: number, delta: number) {
    const next = [...sharedGroups];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    mutation.mutate({ kind: 'reorder-groups', ids: next.map((group) => group.id) });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full max-w-2xl flex-col gap-0 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2"><ClipboardCheck className="size-5" /> Board checklist</SheetTitle>
          <SheetDescription>Keep shared plans and personal tasks together. Personal lists are visible only to you.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3">
            <div>
              <p className="font-semibold">{completedCount} of {taskCount} tasks complete</p>
              <p className="text-sm text-muted-foreground">Progress across the lists you can access.</p>
            </div>
            {taskCount > 0 && <div className="h-2 w-32 overflow-hidden rounded-full bg-muted" aria-label={`${completedCount} of ${taskCount} tasks complete`}>
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round((completedCount / taskCount) * 100)}%` }} />
            </div>}
          </div>

          {!completed && editable && templateGroups.length > 0 && !templateOpen && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed p-3">
            <p className="text-sm text-muted-foreground">A starter checklist is available for this plan type.</p>
            <Button type="button" size="sm" variant="outline" onClick={openTemplate}>Use starter checklist</Button>
          </div>}

          {!completed && editable && templateOpen && <section aria-label="Starter checklist" className="space-y-3 rounded-xl border p-3">
            <div>
              <p className="font-semibold">Starter checklist</p>
              <p className="text-sm text-muted-foreground">Pick the lists to add. Existing list names are skipped.</p>
            </div>
            <div className="space-y-2">
              {templateGroups.map((group) => <label key={group.key} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={templateKeys.includes(group.key)}
                  onChange={(event) => setTemplateKeys((current) => event.target.checked ? [...current, group.key] : current.filter((key) => key !== group.key))}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{group.title}</span>
                  <span className="block text-xs text-muted-foreground">{group.tasks.length} {group.tasks.length === 1 ? 'task' : 'tasks'}</span>
                </span>
              </label>)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={templateKeys.length === 0 || mutation.isPending} onClick={() => { mutation.mutate({ kind: 'apply-template', keys: templateKeys }); setTemplateOpen(false); }}>Add selected lists</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setTemplateOpen(false)}>Not now</Button>
            </div>
          </section>}

          {boardId && !completed && <form className="space-y-2 rounded-xl border p-3" onSubmit={(event) => { event.preventDefault(); createGroup(editable ? 'SHARED' : 'PRIVATE'); }}>
            <Label htmlFor="new-checklist-name">Create a list</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="new-checklist-name" value={newGroup} onChange={(event) => setNewGroup(event.target.value)} maxLength={100} placeholder="e.g. Before we go" className="min-w-40 flex-1" />
              {editable && <Button type="submit" size="sm" disabled={!newGroup.trim() || mutation.isPending}><Users /> Shared list</Button>}
              <Button type="button" variant="outline" size="sm" disabled={!newGroup.trim() || mutation.isPending} onClick={() => createGroup('PRIVATE')}><LockKeyhole /> Personal list</Button>
            </div>
            {!editable && <p className="text-xs text-muted-foreground">You can create a personal list. Ask a board member to add a shared checklist.</p>}
          </form>}

          {query.isPending && <p className="py-8 text-center text-sm text-muted-foreground" role="status">Loading checklists…</p>}
          {query.isError && <div className="rounded-xl border border-destructive/30 p-4 text-sm">
            <p role="alert" className="text-destructive">{query.error.message}</p>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Try again</Button>
          </div>}
          {error && !query.isError && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error.message}</p>}
          {query.isSuccess && groups.length === 0 && <div className="rounded-2xl border border-dashed px-5 py-10 text-center">
            <ClipboardCheck className="mx-auto mb-3 size-8 text-muted-foreground" />
            <p className="font-semibold">No checklists yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Create a shared list for the group or a private list for yourself.</p>
          </div>}

          {groups.map((group) => {
            const sharedIndex = sharedGroups.findIndex((entry) => entry.id === group.id);
            const canManage = !completed && (group.visibility === 'SHARED' ? editable : group.createdBy === viewerId);
            return <ChecklistGroupCard
              key={group.id}
              group={group}
              members={members}
              viewerId={viewerId}
              canManage={canManage}
              completed={completed}
              busy={mutation.isPending}
              sharedIndex={sharedIndex}
              sharedCount={sharedGroups.length}
              onChange={(change) => mutation.mutate(change)}
              onMoveGroup={moveGroup}
            />;
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ChecklistGroupCard({
  group,
  members,
  viewerId,
  canManage,
  completed,
  busy,
  sharedIndex,
  sharedCount,
  onChange,
  onMoveGroup,
}: {
  group: BoardChecklistGroup;
  members: MemberOption[];
  viewerId?: string;
  canManage: boolean;
  completed: boolean;
  busy: boolean;
  sharedIndex: number;
  sharedCount: number;
  onChange: (change: Change) => void;
  onMoveGroup: (index: number, delta: number) => void;
}) {
  const [draftTask, setDraftTask] = useState('');
  const [title, setTitle] = useState(group.title);
  const [descriptionTask, setDescriptionTask] = useState<string | null>(null);
  const tasks = [...group.tasks].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  const doneCount = tasks.filter((task) => task.completed).length;

  function update(task: BoardChecklistTask, patch: ChecklistTaskPatch) {
    onChange({ kind: 'update-task', taskId: task.id, patch });
  }

  function reorder(taskIndex: number, delta: number) {
    const target = taskIndex + delta;
    if (target < 0 || target >= tasks.length) return;
    const next = [...tasks];
    [next[taskIndex], next[target]] = [next[target], next[taskIndex]];
    onChange({ kind: 'reorder-tasks', groupId: group.id, ids: next.map((task) => task.id) });
  }

  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <header className="flex items-center gap-2 border-b bg-muted/20 p-3">
        <div className="min-w-0 flex-1">
          {canManage ? <Input key={`${group.id}:${group.updatedAt}`} value={title} maxLength={100} aria-label="Checklist name" onChange={(event) => setTitle(event.target.value)}
            onBlur={() => { if (title.trim() && title !== group.title) onChange({ kind: 'rename-group', groupId: group.id, title: title.trim() }); }} />
            : <h3 className="truncate font-semibold">{group.title}</h3>}
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            {group.visibility === 'SHARED' ? <Users className="size-3" /> : <LockKeyhole className="size-3" />}
            {group.visibility === 'SHARED' ? 'Shared with board' : 'Personal'} · {doneCount}/{tasks.length} done
          </p>
        </div>
        {group.visibility === 'SHARED' && canManage && <div className="flex">
          <Button variant="ghost" size="icon-sm" aria-label="Move list up" disabled={busy || sharedIndex <= 0} onClick={() => onMoveGroup(sharedIndex, -1)}><ArrowUp /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Move list down" disabled={busy || sharedIndex >= sharedCount - 1} onClick={() => onMoveGroup(sharedIndex, 1)}><ArrowDown /></Button>
        </div>}
        {canManage && <Button variant="ghost" size="icon-sm" aria-label={`Delete ${group.title}`} disabled={busy} onClick={() => {
          if (window.confirm('Delete this checklist and all its tasks?')) onChange({ kind: 'delete-group', groupId: group.id });
        }}><Trash2 className="text-destructive" /></Button>}
      </header>

      {tasks.length > 0 && <div className="divide-y">
        {tasks.map((task, index) => {
          const canComplete = !completed && (canManage || task.assignedTo === viewerId);
          const assignedName = members.find(({ id }) => id === task.assignedTo)?.name ?? 'Unassigned';
          return <div key={task.id} className="space-y-2 p-3">
            <div className="flex items-center gap-2">
              <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={task.completed} disabled={!canComplete || busy}
                aria-label={`${task.completed ? 'Reopen' : 'Complete'} ${task.title}`} onChange={(event) => update(task, { completed: event.target.checked })} />
              {canManage ? <Input key={`${task.id}:${task.updatedAt}`} className={task.completed ? 'text-muted-foreground line-through' : ''} defaultValue={task.title} maxLength={160}
                aria-label="Task title" onBlur={(event) => { const value = event.target.value.trim(); if (value && value !== task.title) update(task, { title: value }); }} />
                : <p className={`min-w-0 flex-1 text-sm ${task.completed ? 'text-muted-foreground line-through' : ''}`}>{task.title}</p>}
              <div className="flex shrink-0">
                {canManage && <>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Move task up" disabled={busy || index === 0} onClick={() => reorder(index, -1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Move task down" disabled={busy || index === tasks.length - 1} onClick={() => reorder(index, 1)}><ArrowDown /></Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${task.title}`} disabled={busy} onClick={() => {
                    if (window.confirm('Delete this checklist task?')) onChange({ kind: 'delete-task', taskId: task.id });
                  }}><Trash2 className="text-destructive" /></Button>
                </>}
                {task.completed && <Check className="mr-2 size-4 text-primary" aria-hidden />}
              </div>
            </div>
            <div className="ml-6 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{assignedName}</span>
              {task.dueAt && <span className="text-xs text-muted-foreground">Due {dateInputValue(task.dueAt)}</span>}
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">{task.priority.toLowerCase()} priority</span>
              {canManage && <details className="basis-full pt-1">
                <summary className="w-fit cursor-pointer text-xs font-medium text-muted-foreground">Task details</summary>
                <div className="mt-2 grid gap-2 rounded-lg bg-muted/30 p-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium">Assigned to
                    <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={task.assignedTo ?? ''}
                      onChange={(event) => update(task, { assignedTo: event.target.value || null })} disabled={busy}>
                      <option value="">Nobody</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-medium">Due date
                    <Input type="date" value={dateInputValue(task.dueAt)} disabled={busy}
                      onChange={(event) => update(task, { dueAt: dateInputToIso(event.target.value) })} />
                  </label>
                  <label className="space-y-1 text-xs font-medium">Priority
                    <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={task.priority}
                      onChange={(event) => update(task, { priority: event.target.value as BoardChecklistTask['priority'] })} disabled={busy}>
                      <option value="LOW">Low</option><option value="NORMAL">Normal</option><option value="HIGH">High</option>
                    </select>
                  </label>
                  <div className="space-y-1 text-xs font-medium">Description
                    {descriptionTask === task.id ? <Textarea defaultValue={task.description ?? ''} maxLength={2000} rows={2}
                      aria-label="Task description" onBlur={(event) => { const value = event.target.value.trim() || null; if (value !== task.description) update(task, { description: value }); setDescriptionTask(null); }} />
                      : <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setDescriptionTask(task.id)}>{task.description || 'Add a note'}</Button>}
                  </div>
                </div>
              </details>}
              {!canManage && task.description && <p className="basis-full text-xs text-muted-foreground">{task.description}</p>}
            </div>
          </div>;
        })}
      </div>}

      {tasks.length === 0 && <p className="px-3 py-5 text-center text-sm text-muted-foreground">This list is ready for tasks.</p>}
      {canManage && <form className="flex gap-2 border-t p-3" onSubmit={(event) => {
        event.preventDefault();
        if (!draftTask.trim()) return;
        onChange({ kind: 'create-task', groupId: group.id, title: draftTask.trim() });
        setDraftTask('');
      }}>
        <Input aria-label="New task" placeholder="Add a task" maxLength={160} value={draftTask} onChange={(event) => setDraftTask(event.target.value)} />
        <Button type="submit" size="icon" aria-label="Add task" disabled={busy || !draftTask.trim()}><Plus /></Button>
      </form>}
    </section>
  );
}
