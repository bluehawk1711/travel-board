import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { boardCoverPlaceholder } from '@/constants/board-cover';
import { Avatar } from '@/components/avatar';
import { BoardNotificationPreference } from '@/components/board/board-notification-preference';
import { ThemedText } from '@/components/themed-text';
import { ActionRow } from '@/components/ui/action-row';
import { AppSheet } from '@/components/ui/app-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { BoardDetail } from '@/lib/board-types';
import { formatRange } from '@/lib/board-display';
import type { BoardMember } from '@/lib/types';

export function BoardMenuSheet({
  board,
  viewerId,
  canEdit,
  isAdmin,
  members,
  unread,
  onClose,
  onEditDetails,
  onChat,
  onTravelers,
  onNotes,
  onOverview,
  onCopy,
  onComplete,
  onDelete,
}: {
  board: BoardDetail;
  viewerId?: string;
  canEdit: boolean;
  isAdmin: boolean;
  members: BoardMember[];
  unread: number;
  onClose: () => void;
  onEditDetails: () => void;
  onChat: () => void;
  onTravelers: () => void;
  onNotes: () => void;
  onOverview: () => void;
  onCopy: () => void;
  onComplete: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const dateRange = formatRange(board.startDate, board.endDate);
  const subtitle = [board.title, dateRange].filter(Boolean).join(' · ');
  const workspace = [
    canEdit ? (
      <ActionRow
        key="edit"
        grouped
        icon="create-outline"
        label="Edit board details"
        description="Title, cover, destination and dates"
        onPress={onEditDetails}
      />
    ) : null,
    board.role && viewerId ? (
      <ActionRow
        key="chat"
        grouped
        icon="chatbubble-outline"
        label="Trip chat"
        description="Talk with travelers on this board"
        badge={unread}
        onPress={onChat}
      />
    ) : null,
    board.role ? (
      <ActionRow
        key="travelers"
        grouped
        icon="people-outline"
        label="Travelers"
        description="Invite people and manage access"
        trailing={members.length > 0 ? (
          <View style={styles.avatarStack}>
            {members.slice(0, 3).map((member, index) => (
              <View
                key={member.userId}
                style={[
                  styles.avatarWrap,
                  index > 0 && styles.avatarOverlap,
                  { borderColor: theme.surfaceCard },
                ]}
              >
                <Avatar uri={member.user.avatarUrl} name={member.user.name} size={24} />
              </View>
            ))}
          </View>
        ) : undefined}
        onPress={onTravelers}
      />
    ) : null,
    board.role && viewerId ? (
      <ActionRow
        key="notes"
        grouped
        icon="document-text-outline"
        label="Board notes"
        description="Shared notes for the whole trip"
        onPress={onNotes}
      />
    ) : null,
  ].filter(Boolean);

  const actions = [
    <ActionRow
      key="overview"
      grouped
      icon="eye-outline"
      label="Board overview"
      description="View the public board page"
      onPress={onOverview}
    />,
    <ActionRow
      key="copy"
      grouped
      icon="copy-outline"
      label="Duplicate board"
      description="Make a copy you can edit"
      onPress={onCopy}
    />,
    isAdmin && !board.completedAt ? (
      <ActionRow
        key="complete"
        grouped
        icon="checkmark-circle-outline"
        label="Complete trip"
        description="Lock the board, itinerary and budget"
        onPress={onComplete}
      />
    ) : null,
  ].filter(Boolean);

  return (
    <AppSheet
      title="Board menu"
      subtitle={subtitle || undefined}
      leading={(
        <Image
          source={board.coverImageUrl ? { uri: board.coverImageUrl } : boardCoverPlaceholder}
          placeholder={boardCoverPlaceholder}
          placeholderContentFit="cover"
          style={styles.cover}
          contentFit="cover"
          transition={150}
        />
      )}
      onClose={onClose}
    >
      {board.role && viewerId ? (
        <BoardNotificationPreference boardId={board.id} viewerId={viewerId} />
      ) : null}

      {workspace.length > 0 ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
            Workspace &amp; people
          </ThemedText>
          <View style={[styles.group, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            {workspace.map((row, index) => (
              <View key={index}>
                {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.borderSubtle }]} /> : null}
                {row}
              </View>
            ))}
          </View>
        </>
      ) : null}

      {actions.length > 0 ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
            Board actions
          </ThemedText>
          <View style={[styles.group, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            {actions.map((row, index) => (
              <View key={index}>
                {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.borderSubtle }]} /> : null}
                {row}
              </View>
            ))}
          </View>
        </>
      ) : null}

      {isAdmin ? (
        <View style={[styles.group, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <ActionRow
            grouped
            icon="trash-outline"
            label="Delete board"
            description="Remove the board and its stops"
            danger
            onPress={onDelete}
          />
        </View>
      ) : null}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  cover: { width: 44, height: 44, borderRadius: 12 },
  sectionLabel: { paddingTop: Spacing.one },
  group: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  avatarWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarOverlap: { marginLeft: -10 },
});
