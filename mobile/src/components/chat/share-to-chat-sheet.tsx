import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatPlaceToken } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { EmptySection } from '@/components/ui/empty-section';
import { LoadingSection } from '@/components/ui/loading-section';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { isUuid } from '@/lib/uuid';

export interface ShareToChatPlace {
  id: string;
  name: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  /** Fallback text link when the place is not a catalog row (e.g. Google place). */
  link?: string | null;
}

/**
 * Share a place into any conversation. Catalog places use the place token so
 * the chat shows a place card; provider places send name and link text.
 */
export function ShareToChatSheet({
  place,
  onClose,
}: {
  place: ShareToChatPlace;
  onClose: () => void;
}) {
  const theme = useTheme();
  const viewerId = useAuthStore((state) => state.user?.id);
  const showToast = useToastStore((state) => state.showToast);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const conversations = useQuery({
    queryKey: queryKeys.conversations(),
    queryFn: () => api.getConversations(),
  });

  const send = useMutation({
    mutationFn: (conversationId: string) => {
      const body = isUuid(place.id)
        ? formatPlaceToken({
            placeId: place.id,
            title: place.name,
            subtitle: place.subtitle ?? null,
            imageUrl: place.imageUrl ?? null,
          })
        : [place.name, place.subtitle, place.link].filter(Boolean).join('\n');
      return api.sendMessage(conversationId, body);
    },
    onMutate: (conversationId) => setSendingId(conversationId),
    onSuccess: () => {
      showToast('Sent to chat', 'success');
      onClose();
    },
    onError: (error) => {
      showToast(
        error instanceof ApiError ? error.message : 'Could not send this place. Try again.',
        'error',
      );
    },
    onSettled: () => setSendingId(null),
  });

  const items = useMemo(() => {
    return (conversations.data ?? []).map((conversation) => {
      const others = conversation.members.filter((member) => member.userId !== viewerId);
      const name =
        conversation.name?.trim() ||
        others.map((member) => member.name).join(', ') ||
        'Chat';
      return { conversation, name, avatarUrl: others[0]?.avatarUrl ?? null };
    });
  }, [conversations.data, viewerId]);

  return (
    <AppSheet title="Send to chat" onClose={onClose}>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
        {place.name}
      </ThemedText>
      {conversations.isPending ? <LoadingSection for="chats" /> : null}
      {conversations.isError ? (
        <EmptySection
          icon="cloud-offline-outline"
          title="Could not load your chats."
          action="Try again"
          onAction={() => void conversations.refetch()}
        />
      ) : null}
      {conversations.isSuccess && items.length === 0 ? (
        <EmptySection icon="chatbubble-outline" title="No chats yet." />
      ) : null}
      {items.length > 0 ? (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {items.map(({ conversation, name, avatarUrl }) => {
            const busy = sendingId === conversation.id;
            return (
              <Pressable
                key={conversation.id}
                accessibilityRole="button"
                accessibilityLabel={`Send to ${name}`}
                disabled={Boolean(sendingId)}
                onPress={() => send.mutate(conversation.id)}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: theme.surfaceCard,
                    borderColor: theme.borderSubtle,
                    opacity: busy ? 0.6 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Avatar uri={avatarUrl} name={name} size={38} />
                <View style={styles.rowCopy}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {busy ? 'Sending…' : conversation.type === 'BOARD' ? 'Board chat' : 'Direct chat'}
                  </ThemedText>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 320 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 58,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: Spacing.two,
  },
  rowCopy: { flex: 1, minWidth: 0, gap: 1 },
});
