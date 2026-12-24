import { useMutation, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  EXPERIENCE_THEMES,
  EXPERIENCE_TYPES,
  UI_MESSAGES,
  type ExperienceType,
} from '@travel-board/shared';
import { EXPERIENCE_IMAGES } from '@/constants/experience-images';

import { Reveal } from '@/components/premium/motion';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { DatePickerSheet, parseDateValue } from '@/components/ui/date-picker-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/lib/auth-store';

type PlanDraft = { experience: ExperienceType; title: string; startDate?: string; endDate?: string };

export default function CreateBoardScreen() {
  const viewerId = useAuthStore((state) => state.user?.id);
  if (!viewerId) return null;
  return <DraftLoader key={viewerId} storageKey={`board-create-draft.v1.${viewerId}`} />;
}

function DraftLoader({ storageKey }: { storageKey: string }) {
  const [saved, setSaved] = useState<PlanDraft | null>();

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!raw) {
          if (active) setSaved(null);
          return;
        }

        const value = JSON.parse(raw) as Partial<PlanDraft> & {
          values?: { title?: string };
        };
        const experience = EXPERIENCE_TYPES.includes(value.experience as ExperienceType)
          ? value.experience as ExperienceType
          : 'TRIP';
        const title = typeof value.title === 'string'
          ? value.title
          : typeof value.values?.title === 'string'
            ? value.values.title
            : '';
        const startDate = typeof value.startDate === 'string' ? value.startDate : undefined;
        const endDate = typeof value.endDate === 'string' ? value.endDate : undefined;
        if (active) setSaved({ experience, title, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) });
      })
      .catch(() => {
        if (active) setSaved(null);
      });

    return () => { active = false; };
  }, [storageKey]);

  if (saved === undefined) {
    return (
      <SafeAreaView>
        <LoadingSection for="form" />
      </SafeAreaView>
    );
  }

  return <CreatePlan storageKey={storageKey} saved={saved} />;
}

function CreatePlan({ storageKey, saved }: { storageKey: string; saved: PlanDraft | null }) {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const persistQueue = useRef(Promise.resolve());
  const complete = useRef(false);
  const [experienceType, setExperienceType] = useState<ExperienceType>(saved?.experience ?? 'TRIP');
  const [title, setTitle] = useState(saved?.title ?? '');
  const [startDate, setStartDate] = useState(saved?.startDate ?? '');
  const [endDate, setEndDate] = useState(saved?.endDate ?? '');
  const [dateOpen, setDateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const palette = EXPERIENCE_THEMES[experienceType];
  const trimmedTitle = title.trim();

  useEffect(() => {
    if (complete.current) return;
    const draft = JSON.stringify({ experience: experienceType, title, startDate, endDate });
    persistQueue.current = persistQueue.current
      .then(() => AsyncStorage.setItem(storageKey, draft))
      .catch(() => {});
  }, [experienceType, storageKey, title, startDate, endDate]);

  const openEditor = (id: string) => {
    router.replace({ pathname: '/board/[id]', params: { id, entry: 'editor' } });
  };

  const create = useMutation({
    mutationFn: () => api.createBoard({
      title: trimmedTitle,
      experienceType,
      boardType: 'ITINERARY',
      visibility: 'PRIVATE',
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : startDate ? { endDate: startDate } : {}),
    }),
    onSuccess: (board) => {
      complete.current = true;
      persistQueue.current = persistQueue.current
        .then(() => AsyncStorage.removeItem(storageKey))
        .catch(() => {});
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeAll() });
      track('clickCreateBoard', { boardId: board.id, boardType: board.boardType });
      hapticFeedback('success');
      openEditor(board.id);
    },
    onError: (err) => {
      hapticFeedback('error');
      setError(err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR);
    },
  });

  const chooseExperience = (type: ExperienceType) => {
    if (type === experienceType) return;
    hapticFeedback('selection');
    setExperienceType(type);
    setError(null);
  };

  const submit = () => {
    if (create.isPending) return;
    if (!trimmedTitle) {
      setError('Add a name for your scoutboard to continue.');
      return;
    }
    setError(null);
    hapticFeedback('light');
    create.mutate();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        <ScreenHeader title="Create a scoutboard" onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/boards');
        }} />

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Reveal style={styles.section}>
            <View style={styles.intro}>
              <ThemedText accessibilityRole="header" style={styles.headline}>
                What are we planning?
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                Pick the kind of experience you want to put together.
              </ThemedText>
            </View>

            <View style={styles.grid}>
              {EXPERIENCE_TYPES.map((type, index) => {
                const active = type === experienceType;
                const experience = EXPERIENCE_THEMES[type];
                return (
                  <Reveal key={type} delay={index * 28} style={styles.gridItem}>
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityLabel={experience.label}
                      accessibilityState={{ checked: active }}
                      onPress={() => chooseExperience(type)}
                      style={({ pressed }) => [
                        styles.experience,
                        {
                          borderColor: active ? theme.accent : theme.borderSubtle,
                          backgroundColor: active
                            ? (scheme === 'dark' ? 'rgba(237, 94, 57, 0.15)' : '#FFF2ED')
                            : theme.surfaceCard,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Image
                        source={EXPERIENCE_IMAGES[type]}
                        style={styles.photo}
                        contentFit="cover"
                        transition={160}
                      />
                      {active ? (
                        <View style={[styles.check, { backgroundColor: theme.accent }]}>
                          <Ionicons name="checkmark" size={14} color={theme.onAccent} />
                        </View>
                      ) : null}
                      <View style={styles.cardCopy}>
                        <ThemedText type="smallBold" numberOfLines={1}>
                          {experience.label}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                          {experience.kicker}
                        </ThemedText>
                      </View>
                    </Pressable>
                  </Reveal>
                );
              })}
            </View>
          </Reveal>

          <Reveal delay={120} style={styles.nameSection}>
            <View style={styles.nameHeading}>
              <ThemedText accessibilityRole="header" style={styles.nameTitle}>
                Give your scoutboard a name
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Make it easy for everyone to find your plan.
              </ThemedText>
            </View>
            <View style={styles.nameRow}>
              <ThemedInput
                accessibilityLabel="Scoutboard name"
                accessibilityHint="Enter a name for your new scoutboard"
                autoCapitalize="sentences"
                autoCorrect
                maxLength={120}
                placeholder={palette.defaultTitle}
                returnKeyType="done"
                value={title}
                onChangeText={(value) => {
                  setTitle(value);
                  if (error) setError(null);
                }}
                onSubmitEditing={submit}
                style={[
                  styles.titleInput,
                  {
                    backgroundColor: theme.surfaceCard,
                    borderColor: error ? theme.danger : theme.borderSubtle,
                  },
                ]}
              />
              <IconButton
                icon="calendar-outline"
                label="Choose trip dates"
                size={46}
                backgroundColor={theme.accent}
                color={theme.onAccent}
                onPress={() => setDateOpen(true)}
              />
            </View>
            {startDate ? (
              <ThemedText type="small" themeColor="textSecondary">
                {parseDateValue(startDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                {' → '}
                {parseDateValue(endDate || startDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
              </ThemedText>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">Add trip dates (optional)</ThemedText>
            )}
            {error ? (
              <ThemedText accessibilityRole="alert" type="small" style={{ color: theme.danger }}>
                {error}
              </ThemedText>
            ) : null}
          </Reveal>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: theme.background, borderColor: theme.borderSubtle }]}>
          <PillButton
            label="Create scoutboard"
            loading={create.isPending}
            disabled={!trimmedTitle}
            onPress={submit}
            backgroundColor={theme.accent}
            icon={<Ionicons name="arrow-forward" size={19} color={theme.onAccent} />}
          />
        </View>
      </SafeAreaView>
      {dateOpen ? (
        <DatePickerSheet
          mode="range"
          title="Trip dates"
          value={startDate || null}
          endValue={endDate || null}
          onApply={(next) => {
            setStartDate(next.date);
            setEndDate(next.endDate ?? next.date);
            setDateOpen(false);
          }}
          onClose={() => setDateOpen(false)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: 12, gap: 12 },
  section: { gap: 10 },
  intro: { gap: 2 },
  headline: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  gridItem: { width: '48.5%' },
  experience: { flex: 1, borderRadius: Radius.lg, borderWidth: 2, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 2.4 },
  cardCopy: { minHeight: 28, paddingHorizontal: 8, paddingVertical: 3, justifyContent: 'center', gap: 0 },
  check: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameSection: { gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameHeading: { gap: 2 },
  nameTitle: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  titleInput: { flex: 1, minHeight: 46, paddingHorizontal: 14, borderRadius: Radius.lg, borderWidth: 1 },
  footer: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.one + 2, borderTopWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
});
