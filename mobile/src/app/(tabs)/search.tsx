import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Avatar } from '@/components/avatar';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { UI_MESSAGES } from '@travel-board/shared';

export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');

  // User search runs through React Query, keyed by the submitted term.
  const searchQuery = useQuery({
    queryKey: queryKeys.userSearch(submittedQuery),
    queryFn: () => api.searchUsers(submittedQuery),
    enabled: submittedQuery.length > 0,
  });

  const chatMutation = useMutation({
    mutationFn: api.createDirectConversation,
    onSuccess: async (conversation) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.conversations() });
      router.push(`/chat/${conversation.id}`);
    },
    onError: (error) => {
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
  });

  const results = searchQuery.data?.users ?? [];
  const loading = searchQuery.isFetching;
  const searched = submittedQuery.length > 0;
  const queryError = searchQuery.error;
  const error =
    queryError instanceof ApiError
      ? queryError.message
      : queryError
        ? UI_MESSAGES.SEARCH.SEARCH_FAILED
        : null;

  const doSearch = useCallback(() => {
    const q = query.trim();
    if (!q) return;
    Keyboard.dismiss();
    setSubmittedQuery(q);
    track('clickSearchUsers', { query: q });
  }, [query]);

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      {/* Secondary destination (hidden dock tab) — premium back bar. */}
      <ScreenHeader
        variant="large"
        title="Find your people"
        subtitle="Discover travelers and plan your next trip together."
        style={styles.header}
      />
      <View style={[styles.searchPanel, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={[styles.searchRow, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
          <Ionicons name="search-outline" size={19} color={theme.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Search by name"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            returnKeyType="search"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={doSearch}
          />
          {query ? (
            <Pressable onPress={() => { setQuery(''); setSubmittedQuery(''); }} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={19} color={theme.textSecondary} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={doSearch}
            disabled={loading || !query.trim()}
            style={({ pressed }) => [styles.searchBtn, { backgroundColor: theme.primary }, pressed && styles.pressed, (!query.trim() || loading) && styles.disabled]}
          >
            {loading ? <ActivityIndicator size="small" color={theme.onPrimary} /> : <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Search</ThemedText>}
          </Pressable>
        </View>
        <View style={styles.searchHint}>
          <Ionicons name="sparkles-outline" size={14} color={theme.primary} />
          <ThemedText type="small" themeColor="textSecondary">
            Find trip makers, explore their boards, and start a conversation.
          </ThemedText>
        </View>
      </View>

      {error ? (
        <View style={[styles.errorCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <View style={[styles.errorIcon, { backgroundColor: `${theme.danger}18` }]}>
            <Ionicons name="cloud-offline-outline" size={19} color={theme.danger} />
          </View>
          <View style={styles.errorCopy}>
            <ThemedText type="smallBold">Search is unavailable</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {error}. Check your connection or API URL in Settings, then try again.
            </ThemedText>
          </View>
          <View style={styles.errorActions}>
            <Pressable onPress={() => router.push('/settings')} hitSlop={6}>
              <ThemedText type="smallBold" style={{ color: theme.primary }}>Settings</ThemedText>
            </Pressable>
            <Pressable onPress={() => void searchQuery.refetch()} hitSlop={8} accessibilityLabel="Retry search">
              <Ionicons name="refresh" size={19} color={theme.primary} />
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <View>
          <ThemedText type="smallBold">{searched ? 'People' : 'Start with a name'}</ThemedText>
          {searched && !error ? (
            <ThemedText type="small" themeColor="textSecondary">{results.length} {results.length === 1 ? 'traveler' : 'travelers'} found</ThemedText>
          ) : null}
        </View>
        {searched ? (
          <Pressable onPress={() => { setSubmittedQuery(''); setQuery(''); }} hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>Clear</ThemedText>
          </Pressable>
        ) : null}
      </View>

      <FlashList
        data={results}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.resultRow, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Pressable onPress={() => router.push(`/user/${item.id}`)} style={styles.personPress}>
              <Avatar uri={item.avatarUrl} name={item.name} size={50} />
            <View style={styles.resultInfo}>
                <ThemedText type="smallBold" numberOfLines={1}>{item.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">View profile</ThemedText>
            </View>
            </Pressable>
            <Pressable
              onPress={() => chatMutation.mutate(item.id)}
              disabled={chatMutation.isPending}
              accessibilityRole="button"
              accessibilityLabel={`Message ${item.name}`}
              style={({ pressed }) => [styles.messageBtn, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}
            >
              {chatMutation.isPending ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <>
                  <Ionicons name="chatbubble-ellipses-outline" size={17} color={theme.primary} />
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>Message</ThemedText>
                </>
              )}
            </Pressable>
          </View>
        )}
        contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
        ListEmptyComponent={
          searched && !loading && !error ? (
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="people-outline" size={24} color={theme.textSecondary} />
              </View>
              <ThemedText type="smallBold">No travelers found</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>Try another name or a shorter search.</ThemedText>
            </View>
          ) : !searched ? (
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="compass-outline" size={24} color={theme.primary} />
              </View>
              <ThemedText type="smallBold">Your next travel connection starts here</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>Search travelers by name, open their boards, and message them directly.</ThemedText>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { paddingTop: Spacing.two, paddingHorizontal: Spacing.three },
  searchPanel: { marginHorizontal: Spacing.three, marginBottom: Spacing.four, padding: Spacing.two, borderWidth: 1, borderRadius: Radius.xl, gap: Spacing.two },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 56,
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    minHeight: 48,
  },
  searchBtn: {
    minHeight: 42,
    minWidth: 78,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchHint: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginHorizontal: Spacing.three, marginBottom: Spacing.three, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.lg },
  errorIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  errorCopy: { flex: 1, gap: 2 },
  errorActions: { alignItems: 'center', gap: Spacing.one },
  listContent: { paddingHorizontal: Spacing.three, paddingTop: Spacing.one },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.two,
    padding: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  personPress: { minHeight: 56, flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  resultInfo: { flex: 1, gap: 3 },
  messageBtn: { minWidth: 46, minHeight: 44, flexDirection: 'row', gap: 6, paddingHorizontal: Spacing.two, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emptyState: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
  },
  emptyIcon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', maxWidth: 300, lineHeight: 20 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.55 },
});
