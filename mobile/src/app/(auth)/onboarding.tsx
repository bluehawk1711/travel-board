import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogInRow } from '@/components/onboarding/log-in-row';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { useOnboardingStore } from '@/lib/onboarding-store';
import { hapticFeedback } from '@/lib/haptics';
import {
  APP,
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_DESCRIPTIONS,
  ONBOARDING_PLAN_LABELS,
  THEME,
  UI_MESSAGES,
  type OnboardingInterest,
  type OnboardingPlan,
} from '@travel-board/shared';

type PlanOption = { id: OnboardingPlan; image: number };
type InterestOption = { id: OnboardingInterest; image: number };

const PLANS: PlanOption[] = [
  {
    id: 'VACATION_TRIP',
    image: require('@/assets/onboarding-images/Weekend Escape Travel Set.png'),
  },
  {
    id: 'CITY_EXPLORATION',
    image: require('@/assets/onboarding-images/City Exploration Travel Sticker.png'),
  },
  {
    id: 'GROUP_ADVENTURE',
    image: require('@/assets/onboarding-images/Group Expedition Adventure Sticker.png'),
  },
  {
    id: 'JUST_EXPLORING',
    image: require('@/assets/onboarding-images/Just Exploring Travel Adventure.png'),
  },
];

const INTERESTS: InterestOption[] = [
  {
    id: 'CAFE_HIDDEN_GEMS',
    image: require('@/assets/onboarding-images/Cozy Café Courtyard Scene.png'),
  },
  {
    id: 'OUTDOOR_TRAILS',
    image: require('@/assets/onboarding-images/Whimsical Hiking Trail Adventure.png'),
  },
  {
    id: 'SCENIC_VIEWPOINTS',
    image: require('@/assets/onboarding-images/Mountain Viewpoint with Telescope.png'),
  },
  {
    id: 'ART_DESIGN',
    image: require('@/assets/onboarding-images/Creative Design Tools Workspace.png'),
  },
  {
    id: 'ICONIC_LANDMARKS',
    image: require('@/assets/onboarding-images/Global Landmark Travel Collage.png'),
  },
  {
    id: 'LOCAL_STREET_FOOD',
    image: require('@/assets/onboarding-images/Vibrant Indian Street Food Cart.png'),
  },
];

export type AuthMode = 'sign-in' | 'register';

/** Welcome, planning style, then interests. Choices stay local until signup. */
export default function OnboardingScreen() {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const accent = THEME.colors.primary[scheme];
  const plan = useOnboardingStore((state) => state.plan);
  const interests = useOnboardingStore((state) => state.interests);
  const setPlan = useOnboardingStore((state) => state.setPlan);
  const toggleInterest = useOnboardingStore((state) => state.toggleInterest);
  const markSeen = useOnboardingStore((state) => state.markSeen);
  const [step, setStep] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [interestLimitReached, setInterestLimitReached] = useState(false);
  const [entrance] = useState(() => new Animated.Value(1));
  const cardWidth = useMemo(() => Math.floor((width - 52) / 2), [width]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return;
    }
    entrance.setValue(0);
    Animated.timing(entrance, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [entrance, reduceMotion, step]);

  const goToAuth = async (mode: AuthMode = 'sign-in') => {
    await markSeen();
    const route = mode === 'register'
      ? '/(auth)/sign-in?mode=register'
      : '/(auth)/sign-in';
    router.replace(route as Href);
  };

  const handleInterestToggle = (interest: OnboardingInterest) => {
    if (!interests.includes(interest) && interests.length >= 3) {
      setInterestLimitReached(true);
      return;
    }
    setInterestLimitReached(false);
    void toggleInterest(interest);
  };

  const contentMotion = {
    opacity: entrance,
    transform: [
      {
        translateY: entrance.interpolate({
          inputRange: [0, 1],
          outputRange: [reduceMotion ? 0 : 10, 0],
        }),
      },
    ],
  } as const;

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: theme.background }]}
      edges={['top', 'bottom']}
    >
      <View style={styles.header}>
        {step === 0 ? (
          <Image
            source={scheme === 'dark'
              ? require('@/assets/brand/logo-horizontal-light.png')
              : require('@/assets/brand/logo-horizontal-dark.png')}
            contentFit="contain"
            style={styles.wordmark}
            accessibilityLabel={APP.name}
          />
        ) : (
          <Pressable
            onPress={() => setStep((value) => Math.max(0, value - 1))}
            accessibilityRole="button"
            accessibilityLabel={UI_MESSAGES.ONBOARDING.BACK}
            hitSlop={10}
            style={[styles.backButton, { backgroundColor: theme.backgroundElement }]}
          >
            <Ionicons name="arrow-back" size={20} color={theme.text} />
          </Pressable>
        )}
        {step > 0 ? (
          <View
            style={styles.progress}
            accessibilityLabel={UI_MESSAGES.ONBOARDING.STEP_LABEL(step, 2)}
          >
            {[1, 2].map((value) => (
              <View
                key={value}
                style={[
                  styles.progressSegment,
                  { backgroundColor: step >= value ? accent : theme.borderSubtle },
                ]}
              />
            ))}
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}
      </View>

      <Animated.View style={[styles.body, contentMotion]}>
        {step === 0 ? (
          <ScrollView
            contentContainerStyle={styles.introContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.heroFrame, { backgroundColor: theme.background }]}>
              <Image
                source={require('@/assets/onboarding-images/3D Map and Compass Adventure.png')}
                contentFit="contain"
                transition={220}
                style={styles.heroImage}
                accessibilityLabel="Illustrated map, compass and travel adventure"
              />
            </View>
            <View style={styles.introCopy}>
              <ThemedText style={styles.introTitle}>
                {UI_MESSAGES.ONBOARDING.INTRO_TITLE}
              </ThemedText>
              <ThemedText type="default" themeColor="textSecondary" style={styles.introBody}>
                {UI_MESSAGES.ONBOARDING.INTRO_BODY}
              </ThemedText>
            </View>
            <PillButton
              label={UI_MESSAGES.ONBOARDING.GET_STARTED}
              onPress={() => setStep(1)}
              backgroundColor={accent}
              textColor={THEME.colors.primaryForeground[scheme]}
              style={styles.primaryAction}
            />
            <LogInRow onLogIn={() => void goToAuth('sign-in')} />
          </ScrollView>
        ) : step === 1 ? (
          <ScrollView
            contentContainerStyle={styles.selectionContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.headingBlock}>
              <ThemedText type="subtitle" style={styles.heading}>
                {UI_MESSAGES.ONBOARDING.PLAN_TITLE}
              </ThemedText>
              <ThemedText type="default" themeColor="textSecondary">
                {UI_MESSAGES.ONBOARDING.PLAN_BODY}
              </ThemedText>
            </View>
            <View style={styles.planList}>
              {PLANS.map((option) => (
                <SelectionCard
                  key={option.id}
                  width={width - 32}
                  image={option.image}
                  label={ONBOARDING_PLAN_LABELS[option.id]}
                  description={ONBOARDING_PLAN_DESCRIPTIONS[option.id]}
                  selected={plan === option.id}
                  accent={accent}
                  scheme={scheme}
                  theme={theme}
                  onPress={() => void setPlan(option.id)}
                />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
              {UI_MESSAGES.ONBOARDING.PREFERENCES_LATER}
            </ThemedText>
            <PillButton
              label={UI_MESSAGES.ONBOARDING.CONTINUE}
              onPress={() => setStep(2)}
              disabled={!plan}
              backgroundColor={accent}
              textColor={THEME.colors.primaryForeground[scheme]}
              icon={<Ionicons name="arrow-forward" size={18} color={THEME.colors.primaryForeground[scheme]} />}
              style={styles.primaryAction}
            />
            <Pressable
              onPress={() => void goToAuth('register')}
              accessibilityRole="button"
              style={styles.skipButton}
            >
              <ThemedText type="smallBold" style={{ color: theme.textSecondary }}>
                {UI_MESSAGES.ONBOARDING.SKIP_FOR_NOW}
              </ThemedText>
            </Pressable>
            <LogInRow onLogIn={() => void goToAuth('sign-in')} />
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={styles.selectionContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.headingBlock}>
              <ThemedText type="subtitle" style={styles.heading}>
                {UI_MESSAGES.ONBOARDING.INTERESTS_TITLE}
              </ThemedText>
              <ThemedText type="default" themeColor="textSecondary">
                {UI_MESSAGES.ONBOARDING.INTERESTS_BODY}
              </ThemedText>
            </View>
            <View style={styles.grid}>
              {INTERESTS.map((option) => (
                <SelectionCard
                  key={option.id}
                  width={cardWidth}
                  image={option.image}
                  label={ONBOARDING_INTEREST_LABELS[option.id]}
                  selected={interests.includes(option.id)}
                  accent={accent}
                  scheme={scheme}
                  theme={theme}
                  compact
                  onPress={() => handleInterestToggle(option.id)}
                />
              ))}
            </View>
            <View style={styles.interestMeta}>
              <ThemedText type="small" themeColor="textSecondary">
                {UI_MESSAGES.ONBOARDING.INTEREST_COUNT(interests.length)}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {UI_MESSAGES.ONBOARDING.PREFERENCES_LATER}
              </ThemedText>
            </View>
            {interestLimitReached ? (
              <ThemedText type="small" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                {UI_MESSAGES.ONBOARDING.INTERESTS_LIMIT}
              </ThemedText>
            ) : null}
            <PillButton
              label={UI_MESSAGES.AUTH.CREATE_ACCOUNT}
              onPress={() => void goToAuth('register')}
              backgroundColor={accent}
              textColor={THEME.colors.primaryForeground[scheme]}
              icon={<Ionicons name="arrow-forward" size={18} color={THEME.colors.primaryForeground[scheme]} />}
              style={styles.primaryAction}
            />
            <Pressable
              onPress={() => void goToAuth('register')}
              accessibilityRole="button"
              style={styles.skipButton}
            >
              <ThemedText type="smallBold" style={{ color: theme.textSecondary }}>
                {UI_MESSAGES.ONBOARDING.SKIP_FOR_NOW}
              </ThemedText>
            </Pressable>
            <LogInRow onLogIn={() => void goToAuth('sign-in')} />
          </ScrollView>
        )}
      </Animated.View>
    </SafeAreaView>
  );
}

function SelectionCard({
  width,
  image,
  label,
  description,
  selected,
  accent,
  scheme,
  theme,
  compact = false,
  onPress,
}: {
  width: number;
  image: number;
  label: string;
  description?: string;
  selected: boolean;
  accent: string;
  scheme: 'light' | 'dark';
  theme: ReturnType<typeof useTheme>;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        hapticFeedback('selection');
        onPress();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.optionCard,
        {
          width,
          backgroundColor: selected && !compact ? accent : theme.surfaceCard,
          borderColor: selected ? accent : theme.borderSubtle,
          borderWidth: selected ? 2 : 1,
          flexDirection: compact ? 'column' : 'row',
        },
        pressed && styles.pressed,
      ]}
    >
      <View style={compact ? styles.interestImageWrap : styles.planImageWrap}>
        <Image source={image} contentFit="contain" transition={180} style={styles.optionImage} />
        {compact ? (
          <View
            style={[
              styles.interestLabelBar,
              { backgroundColor: selected ? accent : 'rgba(28, 28, 30, 0.72)' },
            ]}
          >
            <ThemedText
              type="smallBold"
              numberOfLines={2}
              style={{
                color: selected ? THEME.colors.primaryForeground[scheme] : '#FFFFFF',
                textAlign: 'center',
              }}
            >
              {label}
            </ThemedText>
          </View>
        ) : null}
        {selected && !compact ? (
          <View style={[styles.check, { backgroundColor: accent }]}>
            <Ionicons name="checkmark" size={15} color={THEME.colors.primaryForeground[scheme]} />
          </View>
        ) : null}
      </View>
      {!compact ? (
        <View style={styles.planCopy}>
          <ThemedText
            type="smallBold"
            numberOfLines={1}
            style={{
              color: selected ? THEME.colors.primaryForeground[scheme] : theme.text,
              fontSize: 16,
              lineHeight: 21,
            }}
          >
            {label}
          </ThemedText>
          {description ? (
            <ThemedText
              type="small"
              numberOfLines={2}
              style={{
                color: selected ? THEME.colors.primaryForeground[scheme] : theme.textSecondary,
              }}
            >
              {description}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 52,
    paddingHorizontal: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  wordmark: { width: 148, height: 34 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { flex: 1, flexDirection: 'row', gap: 6, marginHorizontal: Spacing.two },
  progressSegment: { height: 4, flex: 1, borderRadius: Radius.full },
  body: { flex: 1 },
  introContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
    gap: Spacing.four,
  },
  heroFrame: {
    width: '100%',
    height: 305,
    maxHeight: '42%',
    minHeight: 230,
  },
  heroImage: { width: '100%', height: '100%' },
  introCopy: { gap: Spacing.one },
  introTitle: { fontSize: 34, lineHeight: 41, fontWeight: '800', letterSpacing: -1 },
  introBody: { maxWidth: 340 },
  primaryAction: { alignSelf: 'stretch', minHeight: 54, borderRadius: Radius.full },
  selectionContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
    gap: Spacing.three,
  },
  headingBlock: { gap: Spacing.one, marginBottom: Spacing.one },
  heading: { fontSize: 28, lineHeight: 34, letterSpacing: -0.7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.two },
  planList: { gap: Spacing.two },
  optionCard: {
    borderRadius: 18,
    overflow: 'hidden',
    padding: 6,
    alignItems: 'center',
    gap: Spacing.two,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  planImageWrap: { width: 82, height: 82, borderRadius: 13, overflow: 'hidden', position: 'relative' },
  interestImageWrap: { width: '100%', height: 136, borderRadius: 13, overflow: 'hidden', position: 'relative', backgroundColor: '#F8F7F4' },
  optionImage: { width: '100%', height: '100%' },
  interestLabelBar: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 30, paddingHorizontal: 5, paddingVertical: 5, alignItems: 'center', justifyContent: 'center' },
  planCopy: { flex: 1, justifyContent: 'center', paddingHorizontal: 10, gap: 4 },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: '#FFFFFF',
    borderWidth: 2,
  },
  hint: { textAlign: 'center', marginTop: Spacing.one },
  interestMeta: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two },
  skipButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.985 }], opacity: 0.88 },
});
