import { Ionicons } from '@/components/ui/brand-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MAX_GROUP_MEMBERS, UI_MESSAGES } from '@travel-board/shared';

import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ChatState } from '@/components/chat/chat-state';
import { TripMemberPicker } from '@/components/board/trip-pickers';
import { TripError, TripField, tripStyles } from '@/components/board/workspace-controls';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { LoadingSection } from '@/components/ui/loading-section';
import { IconButton } from '@/components/ui/icon-button';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { ConversationSummary, SearchUser } from '@/lib/types';

/** Full-screen contact picker: usable with a keyboard and independent of tabs. */
export function NewChatModal({
  myId,
  conversations,
  onClose,
}: {
  myId?: string;
  conversations: ConversationSummary[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  const [groupName, setGroupName] = useState('');
  const [selected, setSelected] = useState<SearchUser[]>([]);
  useEffect(() => {
    const timeout = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timeout);
  }, [search]);

  const query = useQuery({
    queryKey: queryKeys.userSearch(term),
    queryFn: () => api.searchUsers(term),
    enabled: mode === 'direct' && term.length >= 2,
  });
  const recent = useMemo(() => {
    const people = new Map<string, SearchUser>();
    for (const conversation of conversations) {
      if (conversation.type !== 'DIRECT') continue;
      for (const member of conversation.members) {
        if (member.userId !== myId)
          people.set(member.userId, {
            id: member.userId,
            name: member.name,
            avatarUrl: member.avatarUrl,
          });
      }
    }
    return [...people.values()];
  }, [conversations, myId]);

  const open = (conversation: { id: string }) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations() });
    Keyboard.dismiss();
    onClose();
    router.push(`/chat/${conversation.id}`);
  };
  const create = useMutation({ mutationFn: api.createDirectConversation, onSuccess: open });
  const group = useMutation({
    mutationFn: () => api.createGroupConversation(groupName.trim(), selected.map((person) => person.id)),
    onSuccess: open,
  });
  const searching = search.trim().length > 0;
  const people = searching
    ? (query.data?.users ?? []).filter((user) => user.id !== myId)
    : recent;
  const waiting = searching && (term !== search.trim() || query.isFetching);

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: theme.chatSurface }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SafeAreaView style={styles.root}>
          <ScreenHeader
            title="New chat"
            showBack={false}
            actions={
              <IconButton
                icon="close"
                label="Close new chat"
                onPress={onClose}
              />
            }
          />
          <View style={[styles.search, tripStyles.wrap]}>
            <Chip label="Direct message" active={mode === 'direct'} disabled={group.isPending || create.isPending} onPress={() => setMode('direct')} />
            <Chip label="Group chat" active={mode === 'group'} disabled={group.isPending || create.isPending} onPress={() => setMode('group')} />
          </View>
          {mode === 'group' ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.list, tripStyles.stack]}>
            <TripField label="Group name (optional)" value={groupName} maxLength={100} onChangeText={setGroupName} />
            <TripMemberPicker label="Find members" selected={selected} onChange={setSelected} limit={MAX_GROUP_MEMBERS - 1} />
            <PillButton label="Create group" loading={group.isPending} disabled={!selected.length} onPress={() => group.mutate()} />
            <TripError>{group.error?.message}</TripError>
          </ScrollView> : <>
          <View style={styles.search}>
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder="Search travelers by name or email"
            />
          </View>
          <ThemedText
            type="smallBold"
            themeColor="textSecondary"
            style={styles.section}
          >
            {searching ? 'SEARCH RESULTS' : 'RECENT CONTACTS'}
          </ThemedText>
          {create.isError ? (
            <ThemedText
              accessibilityRole="alert"
              style={[styles.error, { color: theme.danger }]}
            >
              {UI_MESSAGES.CHAT.START_FAILED}
            </ThemedText>
          ) : null}
          {waiting ? (
            <LoadingSection for="members" />
          ) : null}
          <FlatList
            style={styles.root}
            data={people}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => create.mutate(item.id)}
                disabled={create.isPending}
                accessibilityRole="button"
                accessibilityLabel={`Start chat with ${item.name}`}
                style={({ pressed }) => [
                  styles.person,
                  pressed && { backgroundColor: theme.chatMuted },
                ]}
              >
                <ChatAvatar name={item.name} uri={item.avatarUrl} />
                <View style={styles.copy}>
                  <ThemedText style={styles.name} numberOfLines={1}>
                    {item.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {item.email ?? 'Start a conversation'}
                  </ThemedText>
                </View>
                {create.isPending && create.variables === item.id ? (
                  <ActivityIndicator color={theme.chatAccent} />
                ) : (
                  <Ionicons
                    name="chatbubble-outline"
                    size={20}
                    color={theme.chatAccent}
                  />
                )}
              </Pressable>
            )}
            ListEmptyComponent={
              waiting ? null : query.isError && searching ? (
                <ChatState
                  error
                  title="Search is unavailable"
                  description={UI_MESSAGES.SEARCH.SEARCH_FAILED}
                  action="Try again"
                  onAction={() => void query.refetch()}
                />
              ) : (
                <ChatState
                  title={
                    searching
                      ? 'Find a traveler'
                      : 'Who’s joining your next trip?'
                  }
                  description={
                    searching
                      ? term.length < 2
                        ? 'Enter at least two letters to search by name or email.'
                        : 'No travelers found. Try another name or email.'
                      : 'Search by name or email to message someone new, or choose a recent contact.'
                  }
                />
              )
            }
          />
          </>}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  search: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  section: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    fontSize: 11,
    letterSpacing: 1,
  },
  list: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.four },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 84,
    gap: 12,
    paddingHorizontal: Spacing.one,
    borderRadius: 14,
  },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  loading: { padding: Spacing.two },
  error: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
    fontSize: 13,
  },
});
