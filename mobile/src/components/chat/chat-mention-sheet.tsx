import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { ThemedInput } from '@/components/ui/themed-input';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ConversationMember } from '@/lib/types';

export function ChatMentionSheet({
  visible,
  members,
  currentUserId,
  onSelect,
  onClose,
}: {
  visible: boolean;
  members: ConversationMember[];
  currentUserId?: string;
  onSelect: (member: ConversationMember) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const available = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return members.filter(
      (member) =>
        member.userId !== currentUserId &&
        (!normalized || member.name.toLocaleLowerCase().includes(normalized)),
    );
  }, [currentUserId, members, query]);

  return (
    <AppSheet
      visible={visible}
      title="Mention someone"
      onClose={() => {
        setQuery('');
        onClose();
      }}
      expanded
    >
      <ThemedInput
        accessibilityLabel="Search conversation members"
        placeholder="Search people in this chat"
        returnKeyType="search"
        value={query}
        onChangeText={setQuery}
        style={[
          styles.search,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: theme.borderSubtle,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: 14,
            paddingHorizontal: 14,
          },
        ]}
      />
      {available.length ? (
        <View style={styles.list}>
          {available.map((member) => (
            <Pressable
              key={member.userId}
              accessibilityRole="button"
              accessibilityLabel={`Mention ${member.name}`}
              onPress={() => {
                setQuery('');
                onSelect(member);
              }}
              style={({ pressed }) => [
                styles.member,
                { backgroundColor: pressed ? theme.chatMuted : 'transparent' },
              ]}
            >
              <ChatAvatar name={member.name} uri={member.avatarUrl} size={42} />
              <View style={styles.copy}>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {member.name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Add to message
                </ThemedText>
              </View>
              <ThemedText type="smallBold" style={{ color: theme.chatAccent }}>
                @
              </ThemedText>
            </Pressable>
          ))}
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {query ? 'No matching people in this chat.' : 'There is nobody else in this chat.'}
        </ThemedText>
      )}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  search: { minHeight: 46 },
  list: { gap: Spacing.one },
  member: {
    minHeight: 58,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
});
