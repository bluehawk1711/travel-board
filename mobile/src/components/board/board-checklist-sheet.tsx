import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AppSheet } from '@/components/ui/app-sheet';
import { AnchoredMenu } from '@/components/ui/anchored-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { DateTimeField } from '@/components/ui/date-time-field';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { TripChoices, TripError, TripField, tripStyles } from '@/components/board/workspace-controls';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import {
  buildChecklistTemplate,
  type ExperienceType,
} from '@travel-board/shared';
import type {
  BoardChecklistGroup,
  BoardChecklistTask,
  BoardMember,
  ChecklistPriority,
  ChecklistVisibility,
} from '@/lib/types';

interface TaskDraft {
  groupId: string;
  taskId: string | null;
  title: string;
  description: string;
  dueAt: string | null;
  assignedTo: string | null;
  priority: ChecklistPriority;
}

type ChecklistAction =
  | { kind: 'applyTemplate'; keys: string[] }
  | { kind: 'createGroup'; title: string; visibility: ChecklistVisibility }
  | { kind: 'updateGroup'; groupId: string; title: string }
  | { kind: 'deleteGroup'; groupId: string }
  | { kind: 'reorderGroups'; ids: string[] }
  | { kind: 'createTask'; groupId: string; title: string; description: string | null; dueAt: string | null; assignedTo: string | null; priority: ChecklistPriority }
  | { kind: 'updateTask'; taskId: string; changes: Partial<Pick<BoardChecklistTask, 'title' | 'description' | 'assignedTo' | 'dueAt' | 'priority' | 'completed'>> }
  | { kind: 'deleteTask'; taskId: string }
  | { kind: 'reorderTasks'; groupId: string; ids: string[] };

const priorities: { value: ChecklistPriority; label: string }[] = [
  { value: 'LOW', label: 'Low' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
];

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'SHARED', label: 'Shared' },
  { value: 'PRIVATE', label: 'Private' },
] as const;

function displayDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function BoardChecklistSheet({
  boardId,
  boardTitle,
  viewerId,
  members,
  canManageShared,
  completed,
  experienceType = 'TRIP',
  activityPreferences = [],
  startWithForm = false,
  onClose,
}: {
  boardId: string;
  boardTitle?: string;
  viewerId: string;
  members: BoardMember[];
  canManageShared: boolean;
  completed: boolean;
  experienceType?: ExperienceType;
  activityPreferences?: string[];
  startWithForm?: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [groupTitle, setGroupTitle] = useState('');
  const [groupFormOpen, setGroupFormOpen] = useState(startWithForm);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'group' | 'task'; id: string; title: string } | null>(null);
  const [groupVisibility, setGroupVisibility] = useState<ChecklistVisibility>(canManageShared ? 'SHARED' : 'PRIVATE');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateKeys, setTemplateKeys] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('ALL');
  const [reorder, setReorder] = useState(false);
  const checklistKey = queryKeys.boardChecklists(boardId, viewerId);
  const query = useQuery({
    queryKey: checklistKey,
    queryFn: () => api.getBoardChecklists(boardId),
    enabled: Boolean(boardId && viewerId),
  });
  const groups = useMemo(() => query.data ?? [], [query.data]);
  const mutation = useMutation({
    mutationFn: async (action: ChecklistAction): Promise<void> => {
      switch (action.kind) {
        case 'applyTemplate': await api.applyChecklistTemplate(boardId, action.keys); break;
        case 'createGroup': await api.createChecklistGroup(boardId, action.title, action.visibility); break;
        case 'updateGroup': await api.updateChecklistGroup(boardId, action.groupId, action.title); break;
        case 'deleteGroup': await api.deleteChecklistGroup(boardId, action.groupId); break;
        case 'reorderGroups': await api.reorderChecklistGroups(boardId, action.ids); break;
        case 'createTask': await api.createChecklistTask(boardId, action.groupId, {
          title: action.title,
          description: action.description,
          dueAt: action.dueAt,
          assignedTo: action.assignedTo,
          priority: action.priority,
        }); break;
        case 'updateTask': await api.updateChecklistTask(boardId, action.taskId, action.changes); break;
        case 'deleteTask': await api.deleteChecklistTask(boardId, action.taskId); break;
        case 'reorderTasks': await api.reorderChecklistTasks(boardId, action.groupId, action.ids); break;
      }
    },
    onSuccess: async (_, action) => {
      if (action.kind === 'updateTask' && action.changes.completed !== undefined) {
        hapticFeedback(action.changes.completed ? 'success' : 'selection');
      }
      if (action.kind === 'applyTemplate') { setTemplateOpen(false); setGroupFormOpen(false); }
      if (action.kind === 'createGroup') { setGroupTitle(''); setGroupFormOpen(false); }
      if (action.kind === 'updateGroup') setRenaming(null);
      if (action.kind === 'createTask' || action.kind === 'updateTask') {
        setDraft(null);
      }
      await client.invalidateQueries({ queryKey: queryKeys.boardChecklists(boardId) });
    },
  });
  const editableGroups = useMemo(
    () => groups.filter((group) => group.visibility === 'SHARED' && canManageShared),
    [groups, canManageShared],
  );
  const error = query.error ?? mutation.error;
  const busy = mutation.isPending || completed;
  const existingTitles = new Set(
    groups.filter((group) => group.visibility === 'SHARED').map((group) => group.title),
  );
  const templateGroups = buildChecklistTemplate(experienceType, activityPreferences)
    .filter((group) => !existingTitles.has(group.title));
  const visibleGroups = groups.filter((group) => filter === 'ALL' || group.visibility === filter);
  const totalTasks = groups.reduce((sum, group) => sum + group.tasks.length, 0);
  const doneTasks = groups.reduce((sum, group) => sum + group.tasks.filter((task) => task.completed).length, 0);
  const subtitle = [boardTitle, `${doneTasks} of ${totalTasks} complete`].filter(Boolean).join(' · ');

  const groupEditable = (group: BoardChecklistGroup) => !completed && (
    group.visibility === 'PRIVATE' ? group.createdBy === viewerId : canManageShared
  );
  const startTask = (groupId: string, task?: BoardChecklistTask) => {
    setDraft({
      groupId,
      taskId: task?.id ?? null,
      title: task?.title ?? '',
      description: task?.description ?? '',
      dueAt: task?.dueAt ?? null,
      assignedTo: task?.assignedTo ?? null,
      priority: task?.priority ?? 'NORMAL',
    });
  };
  const saveTask = () => {
    if (!draft || !draft.title.trim()) return;
    const body = {
      title: draft.title.trim(),
      description: draft.description.trim() || null,
      dueAt: draft.dueAt,
      assignedTo: draft.assignedTo,
      priority: draft.priority,
    };
    if (draft.taskId) mutation.mutate({ kind: 'updateTask', taskId: draft.taskId, changes: body });
    else mutation.mutate({ kind: 'createTask', groupId: draft.groupId, ...body });
  };
  const toggleTask = (task: BoardChecklistTask) => {
    mutation.mutate({ kind: 'updateTask', taskId: task.id, changes: { completed: !task.completed } });
  };
  const deleteGroup = (group: BoardChecklistGroup) => setDeleteTarget({ kind: 'group', id: group.id, title: group.title });
  const deleteTask = (task: BoardChecklistTask) => setDeleteTarget({ kind: 'task', id: task.id, title: task.title });

  const moveTask = (group: BoardChecklistGroup, taskId: string, direction: -1 | 1) => {
    const ids = group.tasks.map((task) => task.id);
    const index = ids.indexOf(taskId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    mutation.mutate({ kind: 'reorderTasks', groupId: group.id, ids });
  };
  const moveGroup = (groupId: string, direction: -1 | 1) => {
    const ids = editableGroups.map((group) => group.id);
    const index = ids.indexOf(groupId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    mutation.mutate({ kind: 'reorderGroups', ids });
  };

  return <AppSheet title="Board checklist" subtitle={subtitle || undefined} onClose={onClose} expanded>
    {completed ? <View style={[styles.notice, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></View> : null}
    {error ? <TripError>{(error as Error).message}</TripError> : null}
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry checklist" onPress={() => void query.refetch()} /> : null}

    <View style={styles.topRow}>
      <View style={styles.filterRow}>
        {FILTERS.map((entry) => {
          const active = filter === entry.value;
          return <Pressable
            key={entry.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => setFilter(entry.value)}
            style={[styles.filterChip, { backgroundColor: active ? theme.primary : theme.backgroundElement }]}
          >
            <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>{entry.label}</ThemedText>
          </Pressable>;
        })}
      </View>
      {!completed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reorder checklists and tasks"
          accessibilityState={{ selected: reorder }}
          onPress={() => setReorder((value) => !value)}
          style={[styles.reorderButton, {
            backgroundColor: reorder ? theme.primary : theme.surfaceCard,
            borderColor: reorder ? theme.primary : theme.borderSubtle,
          }]}
        >
          <Ionicons name="swap-vertical" size={14} color={reorder ? theme.onPrimary : theme.text} />
          <ThemedText type="smallBold" style={{ color: reorder ? theme.onPrimary : theme.text }}>Reorder</ThemedText>
        </Pressable>
      ) : null}
    </View>

    {!completed && canManageShared && templateOpen ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Starter checklist</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">Pick the lists to add. Existing list names are skipped.</ThemedText>
        {templateGroups.map((group) => {
          const selected = templateKeys.includes(group.key);
          return <Pressable
            key={group.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            onPress={() => setTemplateKeys((current) => selected ? current.filter((key) => key !== group.key) : [...current, group.key])}
            style={[styles.templateRow, { borderColor: selected ? theme.primary : theme.borderSubtle, backgroundColor: selected ? theme.primaryContainer : 'transparent' }]}
          >
            <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={20} color={selected ? theme.primary : theme.textSecondary} />
            <View style={styles.templateBody}>
              <ThemedText type="smallBold">{group.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{group.tasks.length} {group.tasks.length === 1 ? 'task' : 'tasks'}</ThemedText>
            </View>
          </Pressable>;
        })}
        <View style={tripStyles.wrap}>
          <PillButton compact label="Add selected lists" loading={mutation.isPending && mutation.variables?.kind === 'applyTemplate'} disabled={!templateKeys.length || busy} onPress={() => mutation.mutate({ kind: 'applyTemplate', keys: templateKeys })} />
          <PillButton compact variant="ghost" label="Not now" disabled={busy} onPress={() => setTemplateOpen(false)} />
        </View>
      </View>
    ) : null}

    {visibleGroups.map((group, groupIndex) => {
      const canManage = groupEditable(group);
      const done = group.tasks.filter((task) => task.completed).length;
      const isEditing = renaming?.id === group.id;
      const groupActions = [
        ...(canManage ? [{ key: 'rename', label: 'Rename checklist', onPress: () => setRenaming({ id: group.id, title: group.title }) }] : []),
        ...(group.visibility === 'SHARED' && canManage ? [
          { key: 'up', label: 'Move checklist up', onPress: () => moveGroup(group.id, -1) },
          { key: 'down', label: 'Move checklist down', onPress: () => moveGroup(group.id, 1) },
        ] : []),
        ...(canManage ? [{ key: 'delete', label: 'Delete checklist', danger: true, onPress: () => deleteGroup(group) }] : []),
      ];
      const progress = group.tasks.length ? (done / group.tasks.length) * 100 : 0;
      return <View key={group.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        {isEditing ? (
          <View style={styles.renameRow}>
            <View style={tripStyles.grow}>
              <TripField label="Checklist name" value={renaming.title} onChangeText={(title) => setRenaming({ id: group.id, title })} maxLength={100} />
            </View>
            <IconButton icon="checkmark" label="Save checklist name" size={36} iconSize={18} disabled={busy || !renaming.title.trim()} backgroundColor={theme.backgroundElement} onPress={() => mutation.mutate({ kind: 'updateGroup', groupId: group.id, title: renaming.title.trim() })} />
            <IconButton icon="close" label="Cancel rename" size={36} iconSize={18} disabled={busy} backgroundColor={theme.backgroundElement} onPress={() => setRenaming(null)} />
          </View>
        ) : (
          <View style={styles.groupHeader}>
            <View style={styles.groupTitleRow}>
              <ThemedText style={[styles.groupTitle, { color: theme.text }]} numberOfLines={1}>{group.title}</ThemedText>
              <View style={[styles.visibilityPill, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name={group.visibility === 'SHARED' ? 'people' : 'lock-closed'} size={11} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" style={styles.visibilityText}>{group.visibility === 'SHARED' ? 'Shared' : 'Private'}</ThemedText>
              </View>
            </View>
            <View style={styles.groupHeaderRight}>
              <ThemedText type="small" themeColor="textSecondary">{done} / {group.tasks.length}</ThemedText>
              {reorder && group.visibility === 'SHARED' && canManage ? <>
                <IconButton icon="chevron-up" label="Move checklist up" size={30} iconSize={16} color={theme.textSecondary} disabled={busy || groupIndex === 0} onPress={() => moveGroup(group.id, -1)} />
                <IconButton icon="chevron-down" label="Move checklist down" size={30} iconSize={16} color={theme.textSecondary} disabled={busy || groupIndex === editableGroups.length - 1} onPress={() => moveGroup(group.id, 1)} />
              </> : null}
              {groupActions.length > 0 ? <AnchoredMenu label={`Options for ${group.title}`} actions={groupActions} size={30} iconSize={18} variant="plain" /> : null}
            </View>
          </View>
        )}
        <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.text, width: `${progress}%` }]} />
        </View>

        {!group.tasks.length && draft?.groupId !== group.id ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyGroup}>No tasks yet. Add the first one below.</ThemedText>
        ) : null}

        {group.tasks.map((task, index) => {
          const assignedName = members.find((member) => member.userId === task.assignedTo)?.user.name;
          const mayToggle = !completed && (canManage || task.assignedTo === viewerId);
          const completedLabel = displayDate(task.completedAt);
          const dueLabel = displayDate(task.dueAt);
          const taskActions = canManage ? [
            { key: 'edit', label: 'Edit task', onPress: () => startTask(group.id, task) },
            { key: 'up', label: 'Move task up', onPress: () => moveTask(group, task.id, -1) },
            { key: 'down', label: 'Move task down', onPress: () => moveTask(group, task.id, 1) },
            { key: 'delete', label: 'Delete task', danger: true, onPress: () => deleteTask(task) },
          ] : [];
          return <View key={task.id} style={[styles.taskRow, { borderTopColor: theme.borderSubtle }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={task.title}
              accessibilityState={{ checked: task.completed, disabled: !mayToggle || busy }}
              disabled={!mayToggle || busy}
              onPress={() => toggleTask(task)}
              style={[styles.checkbox, {
                borderColor: task.completed ? theme.primary : theme.borderSubtle,
                backgroundColor: task.completed ? theme.primary : 'transparent',
              }]}
            >
              {task.completed ? <Ionicons name="checkmark" size={14} color={theme.onPrimary} /> : null}
            </Pressable>
            <View style={styles.taskBody}>
              <ThemedText type="smallBold" style={task.completed ? styles.completedText : undefined}>{task.title}</ThemedText>
              {task.description ? <ThemedText type="small" themeColor="textSecondary">{task.description}</ThemedText> : null}
              {(task.priority !== 'NORMAL' || completedLabel || assignedName || dueLabel) ? (
                <View style={styles.taskMeta}>
                  {task.priority === 'HIGH' ? (
                    <View style={[styles.priorityPill, { backgroundColor: `${theme.danger}1A` }]}>
                      <ThemedText type="small" style={[styles.metaText, { color: theme.danger }]}>High priority</ThemedText>
                    </View>
                  ) : null}
                  {task.priority === 'LOW' ? <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>Low priority</ThemedText> : null}
                  {completedLabel ? <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>Completed {completedLabel}</ThemedText> : null}
                  {!task.completed && assignedName ? <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>{assignedName}</ThemedText> : null}
                  {!task.completed && dueLabel ? <ThemedText type="small" themeColor="textSecondary" style={styles.metaText}>Due {dueLabel}</ThemedText> : null}
                </View>
              ) : null}
            </View>
            {canManage ? (
              <View style={styles.taskActions}>
                {reorder ? <>
                  <IconButton icon="chevron-up" label="Move task up" size={28} iconSize={15} color={theme.textSecondary} disabled={busy || index === 0} onPress={() => moveTask(group, task.id, -1)} />
                  <IconButton icon="chevron-down" label="Move task down" size={28} iconSize={15} color={theme.textSecondary} disabled={busy || index === group.tasks.length - 1} onPress={() => moveTask(group, task.id, 1)} />
                </> : null}
                <AnchoredMenu label={`Options for ${task.title}`} actions={taskActions} size={30} iconSize={18} variant="plain" />
              </View>
            ) : null}
          </View>;
        })}

        {draft?.groupId === group.id ? <View style={[styles.composer, { backgroundColor: theme.backgroundElement }]}>
          <TripField label="Task" value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} maxLength={160} autoFocus placeholder="e.g. Confirm the hotel" returnKeyType="next" />
          <TripField label="Details (optional)" value={draft.description} onChangeText={(description) => setDraft({ ...draft, description })} maxLength={2000} multiline placeholder="Add context for your group" />
          <DateTimeField label="Deadline (optional)" value={draft.dueAt} onChange={(dueAt) => setDraft({ ...draft, dueAt })} />
          {group.visibility === 'SHARED' ? <TripChoices label="Assign to" value={draft.assignedTo ?? ''} disabled={busy}
            options={[{ value: '', label: 'Anyone' }, ...members.map((member) => ({ value: member.userId, label: member.user.name }))]}
            onChange={(value) => setDraft({ ...draft, assignedTo: value || null })} /> : null}
          <TripChoices label="Priority" value={draft.priority} options={priorities} disabled={busy}
            onChange={(priority) => setDraft({ ...draft, priority })} />
          <View style={tripStyles.wrap}>
            <PillButton compact variant="secondary" label="Cancel" disabled={busy} onPress={() => setDraft(null)} />
            <PillButton compact label={draft.taskId ? 'Save task' : 'Add task'} loading={mutation.isPending} disabled={!draft.title.trim()} onPress={saveTask} />
          </View>
        </View> : canManage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add task to ${group.title}`}
            disabled={busy}
            onPress={() => startTask(group.id)}
            style={({ pressed }) => [styles.addTaskRow, { borderTopColor: theme.borderSubtle }, pressed && styles.pressed, busy && styles.disabled]}
          >
            <Ionicons name="add" size={16} color={theme.textSecondary} />
            <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1} style={tripStyles.grow}>Add task to {group.title}</ThemedText>
          </Pressable>
        ) : null}
      </View>;
    })}

    {!query.isPending && !query.isError && !visibleGroups.length ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText type="smallBold">{groups.length ? 'No checklists in this filter' : 'No checklists yet'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {groups.length ? 'Try another filter or create a new checklist.' : 'Start with shared trip tasks or keep a personal reminder list.'}
        </ThemedText>
      </View>
    ) : null}

    {!completed && groupFormOpen ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>New checklist</ThemedText>
        <TripField label="Name" value={groupTitle} onChangeText={setGroupTitle} maxLength={100} placeholder="e.g. Before we leave" returnKeyType="done" autoFocus />
        {canManageShared ? <TripChoices label="Who can see this?" value={groupVisibility} disabled={busy}
          options={[{ value: 'SHARED', label: 'Shared with board' }, { value: 'PRIVATE', label: 'Personal to me' }]}
          onChange={setGroupVisibility} /> : null}
        {canManageShared && templateGroups.length > 0 && !templateOpen ? (
          <PillButton compact variant="secondary" label="Use starter checklist" disabled={busy} onPress={() => { setTemplateKeys(templateGroups.map((group) => group.key)); setTemplateOpen(true); }} />
        ) : null}
        <View style={tripStyles.wrap}>
          <PillButton compact variant="secondary" label="Cancel" disabled={busy} onPress={() => setGroupFormOpen(false)} />
          <PillButton compact label="Create checklist" backgroundColor={theme.accent} loading={mutation.isPending && mutation.variables?.kind === 'createGroup'} disabled={!groupTitle.trim() || busy} onPress={() => mutation.mutate({ kind: 'createGroup', title: groupTitle.trim(), visibility: groupVisibility })} />
        </View>
      </View>
    ) : null}

    {!completed && !groupFormOpen ? (
      <PillButton
        label="New checklist"
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="list-outline" size={17} color={theme.onAccent} />}
        onPress={() => setGroupFormOpen(true)}
        style={styles.fullButton}
      />
    ) : null}

    <ConfirmDialog
      visible={deleteTarget !== null}
      title={deleteTarget?.kind === 'group' ? 'Delete checklist?' : 'Delete task?'}
      message={deleteTarget
        ? deleteTarget.kind === 'group'
          ? `“${deleteTarget.title}” and its tasks will be removed.`
          : `“${deleteTarget.title}” will be removed from this checklist.`
        : undefined}
      confirmLabel="Delete"
      destructive
      onConfirm={() => {
        if (!deleteTarget) return;
        if (deleteTarget.kind === 'group') mutation.mutate({ kind: 'deleteGroup', groupId: deleteTarget.id });
        else mutation.mutate({ kind: 'deleteTask', taskId: deleteTarget.id });
        setDeleteTarget(null);
      }}
      onClose={() => setDeleteTarget(null)}
    />
  </AppSheet>;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    overflow: 'hidden',
  },
  notice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    padding: Spacing.three,
  },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  filterChip: { borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: 7 },
  reorderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flex: 1 },
  groupTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700', flexShrink: 1 },
  visibilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  visibilityText: { fontSize: 11, lineHeight: 14 },
  groupHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  renameRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden', marginHorizontal: Spacing.three, marginBottom: Spacing.two },
  progressFill: { height: '100%', borderRadius: 3 },
  emptyGroup: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  taskBody: { flex: 1, gap: 4 },
  completedText: { textDecorationLine: 'line-through', opacity: 0.65 },
  taskMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 11, lineHeight: 15 },
  priorityPill: { borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  taskActions: { flexDirection: 'row', alignItems: 'center', gap: 0 },
  addTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.three,
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composer: { margin: Spacing.three, marginTop: 0, padding: Spacing.three, borderRadius: Radius.lg, gap: Spacing.three },
  templateRow: { flexDirection: 'row', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.two },
  templateBody: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  fullButton: { width: '100%' },
});
