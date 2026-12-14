import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AppSheet } from '@/components/ui/app-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { DateTimeField } from '@/components/ui/date-time-field';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { TripChoices, TripError, TripField, TripPanel, tripStyles } from '@/components/board/workspace-controls';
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

function displayDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function BoardChecklistSheet({
  boardId,
  viewerId,
  members,
  canManageShared,
  completed,
  experienceType = 'TRIP',
  activityPreferences = [],
  onClose,
}: {
  boardId: string;
  viewerId: string;
  members: BoardMember[];
  canManageShared: boolean;
  completed: boolean;
  experienceType?: ExperienceType;
  activityPreferences?: string[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [groupTitle, setGroupTitle] = useState('');
  const [groupVisibility, setGroupVisibility] = useState<ChecklistVisibility>(canManageShared ? 'SHARED' : 'PRIVATE');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateKeys, setTemplateKeys] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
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
      if (action.kind === 'applyTemplate') setTemplateOpen(false);
      if (action.kind === 'createGroup') setGroupTitle('');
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
  const deleteGroup = (group: BoardChecklistGroup) => Alert.alert(
    'Delete checklist?',
    `“${group.title}” and its tasks will be removed.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => mutation.mutate({ kind: 'deleteGroup', groupId: group.id }) },
    ],
  );
  const deleteTask = (task: BoardChecklistTask) => Alert.alert(
    'Delete task?',
    `“${task.title}” will be removed from this checklist.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => mutation.mutate({ kind: 'deleteTask', taskId: task.id }) },
    ],
  );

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

  return <AppSheet title="Board checklist" onClose={onClose} expanded>
    <ThemedText type="small" themeColor="textSecondary">
      Keep shared trip tasks and your private reminders together.
    </ThemedText>
    {completed ? <TripPanel><ThemedText type="smallBold">This board is complete and read-only.</ThemedText></TripPanel> : null}
    {error ? <TripError>{(error as Error).message}</TripError> : null}
    {query.isPending ? <LoadingSection for="board" /> : null}
    {query.isError ? <PillButton compact label="Retry checklist" onPress={() => void query.refetch()} /> : null}
    {!completed && canManageShared && templateGroups.length > 0 && !templateOpen ? <TripPanel>
      <ThemedText type="smallBold">Suggested for this plan</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">Add a starter checklist based on your plan type and activities.</ThemedText>
      <PillButton compact variant="secondary" label="Use starter checklist" disabled={busy} onPress={() => { setTemplateKeys(templateGroups.map((group) => group.key)); setTemplateOpen(true); }} />
    </TripPanel> : null}
    {!completed && canManageShared && templateOpen ? <TripPanel>
      <ThemedText type="smallBold">Starter checklist</ThemedText>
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
    </TripPanel> : null}
    {groups.map((group, groupIndex) => {
      const canManage = groupEditable(group);
      const done = group.tasks.filter((task) => task.completed).length;
      const isEditing = renaming?.id === group.id;
      return <TripPanel key={group.id}>
        <View style={tripStyles.row}>
          <View style={tripStyles.grow}>
            {isEditing ? <TripField label="Checklist name" value={renaming.title} onChangeText={(title) => setRenaming({ id: group.id, title })} maxLength={100} /> : <>
              <ThemedText type="smallBold" numberOfLines={2}>{group.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {group.visibility === 'PRIVATE' ? 'Personal' : 'Shared'} · {done}/{group.tasks.length} complete
              </ThemedText>
            </>}
          </View>
          {group.visibility === 'SHARED' && canManage ? <>
            <IconButton icon="chevron-up" label="Move checklist up" size={40} disabled={busy || groupIndex === 0} backgroundColor={theme.backgroundElement} onPress={() => moveGroup(group.id, -1)} />
            <IconButton icon="chevron-down" label="Move checklist down" size={40} disabled={busy || groupIndex === editableGroups.length - 1} backgroundColor={theme.backgroundElement} onPress={() => moveGroup(group.id, 1)} />
          </> : null}
          {canManage ? isEditing ? <IconButton icon="checkmark" label="Save checklist name" size={40} disabled={busy || !renaming.title.trim()} backgroundColor={theme.backgroundElement} onPress={() => mutation.mutate({ kind: 'updateGroup', groupId: group.id, title: renaming.title.trim() })} /> : <IconButton icon="ellipsis-horizontal" label={`Manage ${group.title}`} size={40} backgroundColor={theme.backgroundElement} onPress={() => Alert.alert(group.title, 'Choose a checklist action.', [
            { text: 'Rename', onPress: () => setRenaming({ id: group.id, title: group.title }) },
            { text: 'Delete', style: 'destructive', onPress: () => deleteGroup(group) },
            { text: 'Cancel', style: 'cancel' },
          ])} /> : null}
        </View>
        {!group.tasks.length ? <ThemedText type="small" themeColor="textSecondary">No tasks yet. Add the first one below.</ThemedText> : null}
        {group.tasks.map((task, index) => {
          const assignedName = members.find((member) => member.userId === task.assignedTo)?.user.name;
          const mayToggle = !completed && (canManage || task.assignedTo === viewerId);
          return <View key={task.id} style={[styles.task, { borderTopColor: theme.borderSubtle }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={task.title}
              accessibilityState={{ checked: task.completed, disabled: !mayToggle || busy }}
              disabled={!mayToggle || busy}
              onPress={() => toggleTask(task)}
              style={[styles.checkbox, { borderColor: task.completed ? theme.tertiary : theme.borderSubtle, backgroundColor: task.completed ? theme.tertiaryLight : 'transparent' }]}
            >
              {task.completed ? <ThemedText type="smallBold" style={{ color: theme.tertiary }}>✓</ThemedText> : null}
            </Pressable>
            <View style={styles.taskBody}>
              <ThemedText type="smallBold" style={task.completed ? styles.completedText : undefined}>{task.title}</ThemedText>
              {task.description ? <ThemedText type="small" themeColor="textSecondary">{task.description}</ThemedText> : null}
              <View style={tripStyles.wrap}>
                {task.priority !== 'NORMAL' ? <ThemedText type="small" themeColor="textSecondary">{task.priority === 'HIGH' ? 'High priority' : 'Low priority'}</ThemedText> : null}
                {assignedName ? <ThemedText type="small" themeColor="textSecondary">{assignedName}</ThemedText> : null}
                {displayDate(task.dueAt) ? <ThemedText type="small" themeColor="textSecondary">Due {displayDate(task.dueAt)}</ThemedText> : null}
                {task.completedAt ? <ThemedText type="small" themeColor="textSecondary">Completed {displayDate(task.completedAt)}</ThemedText> : null}
              </View>
            </View>
            {canManage ? <View style={styles.taskActions}>
              <IconButton icon="chevron-up" label="Move task up" size={36} disabled={busy || index === 0} backgroundColor={theme.backgroundElement} onPress={() => moveTask(group, task.id, -1)} />
              <IconButton icon="chevron-down" label="Move task down" size={36} disabled={busy || index === group.tasks.length - 1} backgroundColor={theme.backgroundElement} onPress={() => moveTask(group, task.id, 1)} />
              <IconButton icon="create-outline" label={`Edit ${task.title}`} size={36} disabled={busy} backgroundColor={theme.backgroundElement} onPress={() => startTask(group.id, task)} />
              <IconButton icon="trash-outline" label={`Delete ${task.title}`} size={36} disabled={busy} color={theme.danger} backgroundColor={theme.backgroundElement} onPress={() => deleteTask(task)} />
            </View> : null}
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
        </View> : canManage ? <PillButton compact variant="ghost" label="Add task" icon={<ThemedText type="smallBold">＋</ThemedText>} disabled={busy} onPress={() => startTask(group.id)} /> : null}
      </TripPanel>;
    })}
    {!completed ? <TripPanel>
      <ThemedText type="smallBold">New checklist</ThemedText>
      <TripField label="Name" value={groupTitle} onChangeText={setGroupTitle} maxLength={100} placeholder="e.g. Before we leave" returnKeyType="done" />
      {canManageShared ? <TripChoices label="Who can see this?" value={groupVisibility} disabled={busy}
        options={[{ value: 'SHARED', label: 'Shared with board' }, { value: 'PRIVATE', label: 'Personal to me' }]}
        onChange={setGroupVisibility} /> : null}
      <PillButton label="Create checklist" loading={mutation.isPending && mutation.variables?.kind === 'createGroup'} disabled={!groupTitle.trim() || busy} onPress={() => mutation.mutate({ kind: 'createGroup', title: groupTitle.trim(), visibility: groupVisibility })} />
    </TripPanel> : null}
    {!query.isPending && !query.isError && !groups.length ? <TripPanel>
      <ThemedText type="smallBold">No checklists yet</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">Start with shared trip tasks or keep a personal reminder list.</ThemedText>
    </TripPanel> : null}
  </AppSheet>;
}

const styles = StyleSheet.create({
  task: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  checkbox: { width: 28, height: 28, borderWidth: 1.5, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  taskBody: { flex: 1, gap: Spacing.one },
  taskActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 84, gap: Spacing.half },
  completedText: { textDecorationLine: 'line-through', opacity: 0.65 },
  composer: { padding: Spacing.three, borderRadius: Radius.lg, gap: Spacing.three },
  templateRow: { flexDirection: 'row', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.two },
  templateBody: { flex: 1, gap: 2 },
});
