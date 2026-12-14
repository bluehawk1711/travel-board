import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MAX_POLL_OPTIONS, type ChatPoll } from '@travel-board/shared';
import { TripError, TripField, tripStyles } from '@/components/board/workspace-controls';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { Ionicons } from '@/components/ui/brand-icons';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { collaborationApi } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import type { ChatMessage } from '@/lib/types';

export function ChatPollCard({ conversationId, message, initialPoll }: { conversationId: string; message: ChatMessage; initialPoll: ChatPoll }) {
  const theme = useTheme();
  const client = useQueryClient();
  const messageId = Number(message.id);
  const key = queryKeys.poll(conversationId, messageId);
  const poll = useQuery({ queryKey: key, queryFn: () => collaborationApi.poll(conversationId, messageId), initialData: initialPoll, staleTime: 15_000 });
  const vote = useMutation({
    mutationFn: (option: number) => collaborationApi.vote(conversationId, messageId, option),
    onSuccess: (result) => {
      hapticFeedback('success');
      client.setQueryData(key, result);
    },
  });
  const total = poll.data.options.reduce((sum, option) => sum + option.votes, 0);
  return <View style={[styles.card, { backgroundColor: theme.chatSurface, borderColor: theme.chatBorder }]}>
    <View style={styles.heading}>
      <View style={[styles.pollIcon, { backgroundColor: theme.chatMuted }]}><Ionicons name="stats-chart-outline" size={18} color={theme.chatAccent} /></View>
      <View style={styles.question}>
        <ThemedText type="smallBold" themeColor="textSecondary">TRIP POLL</ThemedText>
        <ThemedText type="subtitle">{message.body}</ThemedText>
      </View>
    </View>
    {poll.data.options.map(({ label, votes }, index) => {
      const selected = poll.data.myVote === index;
      return <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${label}, ${votes} ${votes === 1 ? 'vote' : 'votes'}`} accessibilityState={{ selected, disabled: vote.isPending }}
        disabled={vote.isPending} onPress={() => vote.mutate(index)} style={[styles.option, { borderColor: selected ? theme.chatAccent : theme.chatBorder, backgroundColor: theme.chatBackground }]}>
        <View pointerEvents="none" style={[styles.progress, { width: `${total ? votes * 100 / total : 0}%`, backgroundColor: theme.chatMuted }]} />
        {selected && <Ionicons name="checkmark" size={16} color={theme.chatAccent} />}
        <ThemedText style={tripStyles.grow}>{label}</ThemedText>
        <ThemedText type="smallBold" themeColor="textSecondary">{votes}</ThemedText>
      </Pressable>;
    })}
    <ThemedText accessibilityLiveRegion="polite" type="small" themeColor="textSecondary">{total} {total === 1 ? 'vote' : 'votes'}</ThemedText>
    <TripError>{(vote.error ?? poll.error)?.message}</TripError>
  </View>;
}

export function CreateChatPollSheet({ conversationId, onCreated, onClose }: { conversationId: string; onCreated: (message: ChatMessage) => void; onClose: () => void }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const last = useRef<{ signature: string; id: string }>(null);
  const labels = options.map((option) => option.trim());
  const distinct = new Set(labels.map((option) => option.toLowerCase())).size === labels.length;
  const create = useMutation({
    mutationFn: () => {
      const text = question.trim();
      const signature = JSON.stringify([text, labels]);
      if (last.current?.signature !== signature) last.current = { signature, id: randomUUID() };
      return collaborationApi.createPoll(conversationId, { question: text, options: labels, clientId: last.current.id });
    },
    onSuccess: (message) => { onCreated(message); onClose(); },
  });
  return <AppSheet title="Create a poll" onClose={onClose} expanded>
    <ThemedText type="small" themeColor="textSecondary">Each traveler can choose one option and change their vote.</ThemedText>
    <TripField label="Question" value={question} onChangeText={setQuestion} placeholder="Should we add this place to our trip?" maxLength={200} />
    {options.map((option, index) => <View key={index} style={tripStyles.row}>
      <View style={tripStyles.grow}><TripField label={`Option ${index + 1}`} value={option} onChangeText={(value) => setOptions((current) => current.map((entry, at) => at === index ? value : entry))} maxLength={100} /></View>
      {options.length > 2 && <IconButton icon="close" label={`Remove option ${index + 1}`} onPress={() => setOptions((current) => current.filter((_, at) => at !== index))} />}
    </View>)}
    {labels.every(Boolean) && !distinct && <ThemedText type="small" themeColor="textSecondary">Give each option a different label.</ThemedText>}
    <TripError>{create.error?.message}</TripError>
    <PillButton label="Add option" variant="ghost" disabled={options.length >= MAX_POLL_OPTIONS} onPress={() => setOptions((current) => [...current, ''])} />
    <PillButton label="Post poll" loading={create.isPending} disabled={!question.trim() || !labels.every(Boolean) || !distinct} onPress={() => create.mutate()} />
  </AppSheet>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.three, minWidth: 250 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pollIcon: { width: 42, height: 42, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  question: { flex: 1, gap: Spacing.half },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.md, minHeight: 54, minWidth: 220, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, overflow: 'hidden' },
  progress: { position: 'absolute', left: 0, top: 0, bottom: 0 },
});
