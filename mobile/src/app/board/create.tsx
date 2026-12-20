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
  BRAND_COLORS,
  EXPERIENCE_THEMES,
  EXPERIENCE_TYPES,
  UI_MESSAGES,
  type ExperienceType,
} from '@travel-board/shared';

import { Reveal } from '@/components/premium/motion';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { LoadingSection } from '@/components/ui/loading-section';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/lib/auth-store';

const EXPERIENCE_IMAGES: Record<ExperienceType, number> = {
  TRIP: require('../../../assets/experience/trip.jpg'),
  HANGOUT: require('../../../assets/experience/hangout.jpg'),
  DATE: require('../../../assets/experience/date.jpg'),
  HIKING: require('../../../assets/experience/hiking.jpg'),
  NIGHT_OUT: require('../../../assets/experience/night-out.jpg'),
  CUSTOM: require('../../../assets/experience/custom.jpg'),
};

type PlanDraft = { experience: ExperienceType; title: string };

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
        if (active) setSaved({ experience, title });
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
  const [error, setError] = useState<string | null>(null);
  const palette = EXPERIENCE_THEMES[experienceType];
  const trimmedTitle = title.trim();

  useEffect(() => {
    if (complete.current) return;
    const draft = JSON.stringify({ experience: experienceType, title });
    persistQueue.current = persistQueue.current
      .then(() => AsyncStorage.setItem(storageKey, draft))
      .catch(() => {});
  }, [experienceType, storageKey, title]);

  const openEditor = (id: string) => {
    router.replace({ pathname: '/board/[id]', params: { id, entry: 'editor' } });
  };

  const create = useMutation({
    mutationFn: () => api.createBoard({
      title: trimmedTitle,
      experienceType,
      boardType: 'ITINERARY',
      visibility: 'PRIVATE',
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
                          borderColor: active ? BRAND_COLORS.terracotta : theme.borderSubtle,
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
                        <View style={styles.check}>
                          <Ionicons name="checkmark" size={16} color={BRAND_COLORS.charcoal} />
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
            backgroundColor={BRAND_COLORS.terracotta}
            textColor={BRAND_COLORS.charcoal}
            icon={<Ionicons name="arrow-forward" size={19} color={BRAND_COLORS.charcoal} />}
          />
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: 32, gap: 28 },
  section: { gap: 18 },
  intro: { gap: 7 },
  headline: { fontSize: 30, lineHeight: 37, fontWeight: '800', letterSpacing: -0.8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridItem: { width: '48.5%' },
  experience: { flex: 1, borderRadius: Radius.lg, borderWidth: 2, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 1.85 },
  cardCopy: { minHeight: 58, paddingHorizontal: 11, paddingVertical: 9, justifyContent: 'center', gap: 3 },
  check: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.terracotta,
  },
  nameSection: { gap: 12 },
  nameHeading: { gap: 5 },
  nameTitle: { fontSize: 23, lineHeight: 30, fontWeight: '800', letterSpacing: -0.45 },
  titleInput: { minHeight: 54, paddingHorizontal: 16, borderRadius: Radius.lg, borderWidth: 1 },
  footer: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
});
