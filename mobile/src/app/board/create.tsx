import { useMutation, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  buildChecklistTemplate, EXPERIENCE_ACTIVITIES, EXPERIENCE_THEMES, EXPERIENCE_TYPES, UI_MESSAGES,
  type ExperienceType,
} from '@travel-board/shared';

import { BoardForm, type BoardFormValues } from '@/components/board-form';
import { PlanLocation } from '@/components/board/plan-location';
import { Flow } from '@/components/panelui/flow';
import { Reveal } from '@/components/premium/motion';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { LoadingSection } from '@/components/ui/loading-section';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/lib/auth-store';
import type { SearchUser } from '@/lib/types';

const EXPERIENCE_IMAGES: Record<ExperienceType, number> = {
  TRIP: require('../../../assets/experience/trip.jpg'),
  HANGOUT: require('../../../assets/experience/hangout.jpg'),
  DATE: require('../../../assets/experience/date.jpg'),
  HIKING: require('../../../assets/experience/hiking.jpg'),
  NIGHT_OUT: require('../../../assets/experience/night-out.jpg'),
  CUSTOM: require('../../../assets/experience/custom.jpg'),
};

const STEPS = ['Experience', 'Format', 'Location', 'Details', 'Checklist'] as const;
const DETAILS = 3;
const CHECKLIST = 4;
const NO_ACTIVITIES: string[] = [];
const MAX_ACTIVITIES = 30;

export default function CreateBoardScreen() {
  const viewerId = useAuthStore((state) => state.user?.id);
  if (!viewerId) return null;
  return <DraftLoader key={viewerId} storageKey={`board-create-draft.v1.${viewerId}`} />;
}

type PlanDraft = {
  step: number;
  experience: ExperienceType;
  activities: Partial<Record<ExperienceType, string[]>>;
  location: string;
  values?: BoardFormValues;
  members?: SearchUser[];
};

function DraftLoader({ storageKey }: { storageKey: string }) {
  const [saved, setSaved] = useState<PlanDraft | null>();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey).then((raw) => {
      const draft: PlanDraft | null = raw ? JSON.parse(raw) : null;
      if (active) setSaved(draft && EXPERIENCE_TYPES.includes(draft.experience) ? draft : null);
    }).catch(() => { if (active) setSaved(null); });
    return () => { active = false; };
  }, [storageKey]);
  if (saved === undefined) return <SafeAreaView><LoadingSection for="form" /></SafeAreaView>;
  return <CreatePlan storageKey={storageKey} saved={saved} />;
}

function CreatePlan({ storageKey, saved }: { storageKey: string; saved: PlanDraft | null }) {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const scroll = useRef<ScrollView>(null);
  const createInFlight = useRef(false);
  const persisted = useRef(Promise.resolve());
  const done = useRef(false);
  const firstStep = Math.max(0, Math.min(saved?.step ?? 0, DETAILS));
  const [step, setStep] = useState(firstStep);
  const [experienceType, setExperienceType] = useState<ExperienceType>(saved?.experience ?? 'TRIP');
  const [activities, setActivities] = useState<Partial<Record<ExperienceType, string[]>>>(saved?.activities ?? {});
  const [location, setLocation] = useState(saved?.location ?? '');
  const [formDraft, setFormDraft] = useState({ values: saved?.values, members: saved?.members });
  const [customActivity, setCustomActivity] = useState('');
  const [detailsMounted, setDetailsMounted] = useState(firstStep === DETAILS);
  const [draft, setDraft] = useState<BoardFormValues | null>(null);
  const [templateKeys, setTemplateKeys] = useState<string[]>([]);
  const [createdBoardId, setCreatedBoardId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const palette = EXPERIENCE_THEMES[experienceType];
  const selectedActivities = activities[experienceType] ?? NO_ACTIVITIES;
  const suggested = EXPERIENCE_ACTIVITIES[experienceType];
  const options = [...new Set([...suggested, ...selectedActivities])];
  const templateGroups = draft ? buildChecklistTemplate(draft.experienceType, draft.activityPreferences) : [];
  const tintedSurface = scheme === 'dark' && !palette.dark ? theme.surfaceCard : palette.surface;
  const tintedInk = scheme === 'dark' && !palette.dark ? theme.text : palette.ink;
  const updateDraft = useCallback((values: BoardFormValues, members: SearchUser[]) => {
    setFormDraft({ values, members });
  }, []);

  useEffect(() => {
    if (done.current) return;
    const payload = JSON.stringify({ step, experience: experienceType, activities, location, ...formDraft });
    persisted.current = persisted.current.then(() => AsyncStorage.setItem(storageKey, payload)).catch(() => {});
  }, [activities, experienceType, formDraft, location, step, storageKey]);

  const openEditor = (id: string) => router.replace({ pathname: '/board/[id]', params: { id, entry: 'editor' } });
  const create = useMutation({
    mutationFn: async ({ values, groups }: { values: BoardFormValues; groups: string[] }) => {
      const board = await api.createBoard(values);
      if (!groups.length) return { board, checklistFailed: false };
      try {
        await api.applyChecklistTemplate(board.id, groups);
        return { board, checklistFailed: false };
      } catch {
        return { board, checklistFailed: true };
      }
    },
    onSuccess: ({ board, checklistFailed }) => {
      done.current = true;
      persisted.current = persisted.current.then(() => AsyncStorage.removeItem(storageKey)).catch(() => {});
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeAll() });
      track('clickCreateBoard', { boardId: board.id, boardType: draft?.boardType });
      hapticFeedback('success');
      if (checklistFailed) setCreatedBoardId(board.id);
      else openEditor(board.id);
    },
    onError: (err) => {
      hapticFeedback('error');
      setError(err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR);
    },
    onSettled: () => { createInFlight.current = false; },
  });

  const go = useCallback((next: number) => {
    if (next === DETAILS) setDetailsMounted(true);
    setError(null);
    setStep(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);

  useFocusEffect(useCallback(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (createInFlight.current) return true;
      if (!step || createdBoardId) return false;
      go(step - 1);
      return true;
    });
    return () => handler.remove();
  }, [createdBoardId, go, step]));

  const back = () => {
    if (createInFlight.current) return;
    if (createdBoardId) { openEditor(createdBoardId); return; }
    if (step > 0) go(step - 1);
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/boards');
  };

  const toggleActivity = (activity: string) => {
    setActivities((current) => {
      const selected = current[experienceType] ?? NO_ACTIVITIES;
      if (!selected.includes(activity) && selected.length >= MAX_ACTIVITIES) return current;
      return {
        ...current,
        [experienceType]: selected.includes(activity)
          ? selected.filter((item) => item !== activity)
          : [...selected, activity],
      };
    });
  };

  const activityText = customActivity.trim();
  const canAddActivity = Boolean(activityText) && selectedActivities.length < MAX_ACTIVITIES &&
    !selectedActivities.some((value) => value.toLowerCase() === activityText.toLowerCase());
  const addActivity = () => {
    if (!canAddActivity) return;
    toggleActivity(suggested.find((value) => value.toLowerCase() === activityText.toLowerCase()) ?? activityText);
    setCustomActivity('');
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        <ScreenHeader title="Create a plan" onBack={back} />
        {!createdBoardId ? (
          <View style={styles.progress} accessibilityLabel={`Step ${step + 1} of ${STEPS.length}. ${STEPS[step]}`}>
            {STEPS.map((label, index) => (
              <View key={label} style={styles.progressItem}>
                <View style={[styles.progressBar, { backgroundColor: index <= step ? theme.primary : theme.borderSubtle }]} />
                {index === step ? <ThemedText type="smallBold">{label}</ThemedText> : null}
              </View>
            ))}
          </View>
        ) : null}
        <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {createdBoardId ? (
            <Reveal style={styles.stack}>
              <ThemedText style={styles.headline}>Your plan is ready</ThemedText>
              <ThemedText themeColor="textSecondary">Add your checklist later from Board options.</ThemedText>
              <PillButton label="Open board" onPress={() => openEditor(createdBoardId)} />
            </Reveal>
          ) : null}
          {!createdBoardId && step === 0 ? (
            <Reveal style={styles.stack}>
              <ThemedText accessibilityRole="header" style={styles.headline}>What are we planning?</ThemedText>
              <View style={styles.grid}>
                {EXPERIENCE_TYPES.map((type, index) => {
                  const active = type === experienceType;
                  const option = EXPERIENCE_THEMES[type];
                  return (
                    <Reveal key={type} delay={index * 32} style={styles.gridItem}>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityLabel={option.label}
                        accessibilityState={{ checked: active }}
                        onPress={() => {
                          if (!active) {
                            hapticFeedback('selection');
                            setCustomActivity('');
                          }
                          setExperienceType(type);
                        }}
                        style={({ pressed }) => [
                          styles.experience,
                          { borderColor: active ? theme.primary : theme.borderSubtle, backgroundColor: theme.surfaceCard },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Image source={EXPERIENCE_IMAGES[type]} style={styles.photo} contentFit="cover" />
                        {active ? <View style={[styles.check, { backgroundColor: theme.primary }]}><Ionicons name="checkmark" size={16} color={theme.onPrimary} /></View> : null}
                        <View style={styles.cardCopy}>
                          <ThemedText type="smallBold">{option.label}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">{option.kicker}</ThemedText>
                          <View style={styles.swatches} accessible={false}>
                            {[option.accent, option.soft, option.surface, option.dark ? option.highlight : option.ink].map((color, at) => (
                              <View key={at} style={[styles.swatch, { backgroundColor: color }]} />
                            ))}
                          </View>
                        </View>
                      </Pressable>
                    </Reveal>
                  );
                })}
              </View>
                <View style={[styles.panel, { backgroundColor: tintedSurface, borderColor: theme.borderSubtle }]}>
                  <ThemedText type="subtitle" style={{ color: tintedInk }}>What sounds good?</ThemedText>
                  {options.length ? <View style={styles.chips}>
                    {options.map((activity) => (
                      <Chip key={activity} label={activity} accent={palette.accent} onAccent={palette.onAccent}
                        active={selectedActivities.includes(activity)}
                        onPress={() => toggleActivity(activity)}
                      />
                    ))}
                  </View> : null}
                  <View style={styles.activityField}>
                    <ThemedInput
                      accessibilityLabel="Custom activity"
                      placeholder="Add your own activity"
                      value={customActivity}
                      onChangeText={setCustomActivity}
                      onSubmitEditing={addActivity}
                      maxLength={60}
                      returnKeyType="done"
                      style={[styles.activityInput, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
                    />
                    <PillButton label="Add" compact disabled={!canAddActivity} onPress={addActivity} />
                  </View>
                </View>
            </Reveal>
          ) : null}
          {!createdBoardId && step === 1 ? (
            <Reveal style={styles.stack}>
              <ThemedText style={styles.headline} accessibilityRole="header">Pick a board format</ThemedText>
              <View style={[styles.panel, { backgroundColor: tintedSurface, borderColor: palette.accent }]}>
                <Flow
                  key={experienceType}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                  style={styles.preview}
                  panOnDrag={false}
                  zoomOnPinch={false}
                  fitViewOnMount
                  fitViewPadding={16}
                  accessibilityLabel="Standard canvas preview with two connected stops"
                >
                  <Flow.Background />
                  <Flow.Node id="start" position={{ x: 0, y: 12 }} draggable={false} accessibilityLabel="First stop">
                    <Image source={EXPERIENCE_IMAGES[experienceType]} style={styles.previewPhoto} contentFit="cover" />
                    <ThemedText type="smallBold" style={styles.nodeLabel}>First stop</ThemedText>
                  </Flow.Node>
                  <Flow.Node id="next" position={{ x: 164, y: 2 }} draggable={false} accessibilityLabel="Next stop">
                    <View style={[styles.routeStop, { backgroundColor: palette.soft }]}><Ionicons name="location-outline" size={28} color="#19191B" /></View>
                    <ThemedText type="smallBold" style={styles.nodeLabel}>Next stop</ThemedText>
                  </Flow.Node>
                  <Flow.Edge from="start" to="next" color={theme.primary} />
                </Flow>
                <ThemedText type="subtitle" style={{ color: tintedInk }}>Standard</ThemedText>
                <ThemedText style={{ color: tintedInk }}>Arrange places on the canvas and connect them in visiting order.</ThemedText>
              </View>
              <View style={[styles.panel, styles.freeform, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                <Ionicons name="shapes-outline" size={24} color={theme.textSecondary} />
                <View style={styles.flex}>
                  <ThemedText type="smallBold">Freeform</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">Coming soon</ThemedText>
                </View>
                <Ionicons name="lock-closed-outline" size={18} color={theme.textSecondary} />
              </View>
            </Reveal>
          ) : null}
          {!createdBoardId && step === 2 ? (
            <Reveal style={styles.stack}>
              <ThemedText style={styles.headline} accessibilityRole="header">Where are you going?</ThemedText>
              <PlanLocation location={location} onChange={setLocation} />
            </Reveal>
          ) : null}
          {detailsMounted && !createdBoardId ? (
            <View style={step === DETAILS ? styles.stack : styles.hidden}>
              <ThemedText style={styles.headline} accessibilityRole="header">Make it yours</ThemedText>
              <BoardForm
                initialValues={saved?.values ?? { visibility: 'PRIVATE' }}
                initialMembers={saved?.members}
                planLocation={location}
                onDraftChange={updateDraft}
                coverPlaceholder={EXPERIENCE_IMAGES[experienceType]}
                titlePlaceholder={palette.defaultTitle}
                lockExperience
                submitLabel="Continue to checklist"
                onSubmit={(values) => {
                  setDraft({ ...values, experienceType, activityPreferences: selectedActivities });
                  go(CHECKLIST);
                }}
              />
            </View>
          ) : null}
          {!createdBoardId && step === CHECKLIST ? (
            <Reveal style={styles.stack}>
              <ThemedText style={styles.headline} accessibilityRole="header">Start with a checklist?</ThemedText>
              <ThemedText themeColor="textSecondary">{templateGroups.length ? 'Choose any shared lists to add to your plan.' : 'This plan has no suggested lists. You can add your own later.'}</ThemedText>
              {templateGroups.map((group) => {
                const checked = templateKeys.includes(group.key);
                return (
                  <Pressable key={group.key} accessibilityRole="checkbox" accessibilityState={{ checked }}
                    disabled={create.isPending}
                    style={[styles.panel, styles.checklist, { borderColor: checked ? theme.primary : theme.borderSubtle, backgroundColor: checked ? theme.primaryContainer : theme.surfaceCard }]}
                    onPress={() => {
                      hapticFeedback('selection');
                      setTemplateKeys((current) => checked ? current.filter((key) => key !== group.key) : [...current, group.key]);
                    }}>
                    <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? theme.primaryDark : theme.textSecondary} />
                    <View style={styles.flex}>
                      <ThemedText type="smallBold">{group.title}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">{group.tasks.map((task) => task.title).join(' · ')}</ThemedText>
                    </View>
                  </Pressable>
                );
              })}
              {error ? <ThemedText accessibilityRole="alert" themeColor="danger">{error}</ThemedText> : null}
            </Reveal>
          ) : null}
        </ScrollView>
        {!createdBoardId && step !== DETAILS ? (
          <View style={[styles.footer, { borderColor: theme.borderSubtle, backgroundColor: theme.background }]}>
            <PillButton
              label={step === CHECKLIST ? 'Create plan' : step === 1 ? 'Continue with Standard' : step === 2 ? 'Continue to details' : `Continue with ${palette.label}`}
              loading={create.isPending}
              onPress={() => {
                if (step < CHECKLIST) { go(step + 1); return; }
                if (createInFlight.current || !draft) return;
                createInFlight.current = true;
                setError(null);
                const available = new Set(templateGroups.map((group) => group.key));
                create.mutate({ values: draft, groups: templateKeys.filter((key) => available.has(key)) });
              }}
              icon={<Ionicons name="arrow-forward" size={19} color={theme.onPrimary} />}
            />
          </View>
        ) : null}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  progress: { flexDirection: 'row', paddingHorizontal: 20, gap: 8, paddingVertical: 12 },
  progressItem: { flex: 1, gap: 6 },
  progressBar: { height: 3, borderRadius: 2 },
  content: { padding: 20, paddingBottom: 28 },
  stack: { gap: 16 },
  headline: { fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -0.9 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridItem: { width: '48.5%' },
  experience: { flex: 1, borderRadius: Radius.lg, borderWidth: 2, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 1.85 },
  cardCopy: { padding: 10, gap: 3 },
  swatches: { flexDirection: 'row', gap: 3, paddingTop: 4 },
  swatch: { flex: 1, height: 5, borderRadius: 3 },
  check: { position: 'absolute', right: 8, top: 8, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  activityField: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  activityInput: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  panel: { borderWidth: 1, padding: 16, borderRadius: Radius.xl, gap: 12 },
  preview: { height: 152, flexGrow: 0 },
  previewPhoto: { height: 64, width: 96, borderRadius: 8 },
  nodeLabel: { paddingTop: 4 },
  routeStop: { height: 58, width: 82, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  freeform: { flexDirection: 'row', alignItems: 'center' },
  checklist: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, gap: 4 },
  hidden: { display: 'none' },
  pressed: { opacity: 0.86 },
  footer: { paddingHorizontal: 20, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
});
