import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChatPhoto } from '@/components/chat/chat-photo';
import { ChatPollCard } from '@/components/chat/chat-poll';
import { ReactionBar } from '@/components/reactions/reaction-bar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { messageTime } from '@/lib/chat-display';
import { splitChatMessageMentions } from '@travel-board/shared';
import type { ChatMessage, ReactionSummary } from '@/lib/types';

export function MessageBubble({
  conversationId,
  message,
  mine,
  grouped,
  senderName,
  showSender,
  reactions,
  onReact,
  onOpenBoard,
  onOpenUser,
  reacting,
  onToggleReactions,
  onCloseReactions,
}: {
  conversationId: string;
  message: ChatMessage;
  mine: boolean;
  grouped: boolean;
  senderName: string;
  showSender: boolean;
  reactions?: ReactionSummary;
  onReact: (emoji: string) => void;
  onOpenBoard: (id: string) => void;
  onOpenUser: (id: string) => void;
  reacting: boolean;
  onToggleReactions: () => void;
  onCloseReactions: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        { marginTop: grouped ? 4 : 12 },
        mine ? styles.mine : styles.theirs,
      ]}
    >
      <Pressable
        accessible={message.poll ? false : undefined}
        onLongPress={onToggleReactions}
        onPress={reacting ? onCloseReactions : undefined}
        delayLongPress={300}
        accessibilityHint="Long press to react to this message"
        accessibilityActions={[
          { name: 'longpress', label: 'React to message' },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'longpress') onToggleReactions();
        }}
        style={[
          styles.bubble,
          { backgroundColor: mine ? theme.chatOutgoing : theme.chatSurface },
          mine ? styles.sent : styles.received,
          grouped && styles.grouped,
        ]}
      >
        {showSender ? (
          <ThemedText
            type="smallBold"
            style={[styles.sender, { color: theme.chatAccent }]}
          >
            {senderName}
          </ThemedText>
        ) : null}
        <View style={styles.body}>
          {message.hasImage ? <ChatPhoto conversationId={conversationId} messageId={message.id} /> : null}
          {message.poll ? <ChatPollCard conversationId={conversationId} message={message} initialPoll={message.poll} /> : splitChatMessageMentions(message.body).map((part, index) =>
            part.kind === 'text' ? (
              <ThemedText key={index} style={styles.messageText}>
                {part.text}
              </ThemedText>
            ) : part.kind === 'user' ? (
              <Pressable
                key={index}
                accessibilityRole="link"
                accessibilityLabel={`Mentioned ${part.name}`}
                onPress={() => onOpenUser(part.userId)}
              >
                <ThemedText
                  style={[styles.messageText, { color: theme.chatAccent, fontWeight: '700' }]}
                >
                  @{part.name}
                </ThemedText>
              </Pressable>
            ) : (
              <Pressable
                key={index}
                accessibilityRole="link"
                accessibilityLabel={`Open board ${part.title}`}
                onPress={() => onOpenBoard(part.boardId)}
                style={[styles.mention, { backgroundColor: theme.chatMuted }]}
              >
                <Ionicons
                  name="map-outline"
                  size={19}
                  color={theme.chatAccent}
                />
                <View style={styles.mentionCopy}>
                  <ThemedText type="small" themeColor="textSecondary">
                    TRAVEL BOARD
                  </ThemedText>
                  <ThemedText type="smallBold" numberOfLines={2}>
                    {part.title}
                  </ThemedText>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={theme.chatAccent}
                />
              </Pressable>
            ),
          )}
        </View>
        <View style={styles.metadata}>
          <ThemedText style={styles.time} themeColor="textSecondary">
            {messageTime(message.createdAt)}
          </ThemedText>
          {mine ? (
            <Ionicons
              name="checkmark"
              size={14}
              color={theme.chatAccent}
              accessibilityLabel="Sent"
            />
          ) : null}
        </View>
      </Pressable>
      <ReactionBar
        inlinePicker
        hideAddButton
        pickerVisible={reacting}
        onPickerClose={onCloseReactions}
        summary={reactions}
        onReact={onReact}
        targetType="MESSAGE"
        targetId={String(message.id)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { maxWidth: '86%', gap: 3 },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: {
    minWidth: 76,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 6,
    borderRadius: 18,
  },
  sent: { borderTopRightRadius: 5 },
  received: { borderTopLeftRadius: 5 },
  grouped: { borderRadius: 18 },
  sender: { marginBottom: 4 },
  body: { gap: 6 },
  messageText: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  metadata: {
    flexDirection: 'row',
    alignSelf: 'flex-end',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  time: { fontSize: 10, lineHeight: 14, fontWeight: '400' },
  mention: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: 12,
    borderRadius: 12,
    minWidth: 190,
    maxWidth: '100%',
  },
  mentionCopy: { flexShrink: 1, gap: 2 },
});
