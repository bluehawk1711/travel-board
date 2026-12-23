import { Image } from 'expo-image';
import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChatPhoto } from '@/components/chat/chat-photo';
import { ChatPollCard } from '@/components/chat/chat-poll';
import { ReactionBar } from '@/components/reactions/reaction-bar';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { messageTime } from '@/lib/chat-display';
import { splitChatMessageMentions, UI_MESSAGES } from '@travel-board/shared';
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
  onOpenPlace,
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
  onOpenPlace: (id: string) => void;
  reacting: boolean;
  onToggleReactions: () => void;
  onCloseReactions: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        { marginTop: grouped ? 4 : 10 },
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
          { backgroundColor: mine ? theme.chatOutgoing : theme.chatMuted },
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
          {message.poll ? (
            <ChatPollCard
              conversationId={conversationId}
              message={message}
              initialPoll={message.poll}
            />
          ) : (
            splitChatMessageMentions(message.body).map((part, index) => {
              if (part.kind === 'text') {
                return (
                  <ThemedText key={index} style={styles.messageText}>
                    {part.text}
                  </ThemedText>
                );
              }
              if (part.kind === 'user') {
                return (
                  <Pressable
                    key={index}
                    accessibilityRole="link"
                    accessibilityLabel={`Mentioned ${part.name}`}
                    onPress={() => onOpenUser(part.userId)}
                  >
                    <ThemedText
                      style={[
                        styles.messageText,
                        { color: theme.chatAccent, fontWeight: '700' },
                      ]}
                    >
                      @{part.name}
                    </ThemedText>
                  </Pressable>
                );
              }
              if (part.kind === 'board') {
                return (
                  <Pressable
                    key={index}
                    accessibilityRole="link"
                    accessibilityLabel={`Open board ${part.title}`}
                    onPress={() => onOpenBoard(part.boardId)}
                    style={({ pressed }) => [
                      styles.shareCard,
                      {
                        backgroundColor: theme.chatSurface,
                        borderColor: theme.chatBorder,
                      },
                      pressed && styles.shareCardPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.shareImage,
                        styles.sharePlaceholder,
                        { backgroundColor: theme.chatOutgoing },
                      ]}
                    >
                      <Ionicons
                        name="map-outline"
                        size={20}
                        color={theme.chatAccent}
                      />
                    </View>
                    <View style={styles.shareCopy}>
                      <ThemedText
                        type="small"
                        themeColor="textSecondary"
                        style={styles.shareEyebrow}
                      >
                        {UI_MESSAGES.CHAT.BOARD_LABEL}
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
                );
              }
              return (
                <Pressable
                  key={index}
                  accessibilityRole="link"
                  accessibilityLabel={`Open place ${part.title}`}
                  onPress={() => onOpenPlace(part.placeId)}
                  style={({ pressed }) => [
                    styles.shareCard,
                    {
                      backgroundColor: theme.chatSurface,
                      borderColor: theme.chatBorder,
                    },
                    pressed && styles.shareCardPressed,
                  ]}
                >
                  {part.imageUrl ? (
                    <Image
                      source={part.imageUrl}
                      style={styles.shareImage}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <View
                      style={[
                        styles.shareImage,
                        styles.sharePlaceholder,
                        { backgroundColor: theme.chatOutgoing },
                      ]}
                    >
                      <Ionicons
                        name="location-outline"
                        size={20}
                        color={theme.chatAccent}
                      />
                    </View>
                  )}
                  <View style={styles.shareCopy}>
                    <ThemedText
                      type="small"
                      themeColor="textSecondary"
                      style={styles.shareEyebrow}
                    >
                      {UI_MESSAGES.CHAT.PLACE_LABEL}
                    </ThemedText>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {part.title}
                    </ThemedText>
                    {part.subtitle ? (
                      <ThemedText
                        type="small"
                        themeColor="textSecondary"
                        numberOfLines={1}
                      >
                        {part.subtitle}
                      </ThemedText>
                    ) : null}
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={15}
                    color={theme.chatAccent}
                  />
                </Pressable>
              );
            })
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
    paddingTop: 8,
    paddingBottom: 6,
    borderRadius: 16,
  },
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
  shareCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 210,
    maxWidth: '100%',
  },
  shareCardPressed: { opacity: 0.78 },
  shareImage: { width: 42, height: 42, borderRadius: 9 },
  sharePlaceholder: { alignItems: 'center', justifyContent: 'center' },
  shareCopy: { flex: 1, minWidth: 0, gap: 1 },
  shareEyebrow: { fontSize: 9, lineHeight: 13, fontWeight: '700', letterSpacing: 0.8 },
});
