import { Image } from 'expo-image';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { ToggleRow } from '@/components/ui/toggle-row';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';
import { useAvatarUpload } from '@/hooks/use-avatar-upload';
import { queryKeys } from '@/lib/query-keys';
import type { AuthUser } from '@/lib/types';
import {
  BRAND_COLORS,
  ONBOARDING_INTEREST_LABELS,
  PROFILE_INTERESTS_MAX,
  UI_MESSAGES,
  USERNAME_PATTERN,
  type OnboardingInterest,
} from '@travel-board/shared';

const P = UI_MESSAGES.SETTINGS.PROFILE;
const FALLBACK_BANNER = require('@/assets/images/board-cover.webp');
const BIO_MAX = 150;

const INTEREST_OPTIONS: {
  key: OnboardingInterest;
  icon: ComponentProps<typeof Ionicons>['name'];
}[] = [
  { key: 'CAFE_HIDDEN_GEMS', icon: 'cafe-outline' },
  { key: 'OUTDOOR_TRAILS', icon: 'walk-outline' },
  { key: 'SCENIC_VIEWPOINTS', icon: 'camera-outline' },
  { key: 'ART_DESIGN', icon: 'color-palette-outline' },
  { key: 'ICONIC_LANDMARKS', icon: 'business-outline' },
  { key: 'LOCAL_STREET_FOOD', icon: 'restaurant-outline' },
];

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
type UsernameCheck = { username: string; status: 'idle' | 'available' | 'taken' };

function FieldLabel({ label, right }: { label: string; right?: ReactNode }) {
  return (
    <View style={styles.labelRow}>
      <ThemedText type="smallBold" style={styles.label}>
        {label}
      </ThemedText>
      {right ?? null}
    </View>
  );
}

export function ProfileEditorPanel({ user }: { user: AuthUser }) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { pickAvatar, pickBanner, uploading, error: avatarError } = useAvatarUpload();
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username ?? '');
  const [homeBase, setHomeBase] = useState(user.homeBase ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [privateProfile, setPrivateProfile] = useState(user.privateProfile ?? false);
  const [interests, setInterests] = useState<OnboardingInterest[]>(user.onboardingInterests ?? []);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState<UsernameCheck | null>(null);

  const pageBackground = dark ? theme.background : BRAND_COLORS.background;
  const palette = {
    card: theme.surfaceCard,
    border: dark ? theme.borderSubtle : '#E8E2D8',
    divider: dark ? theme.borderSubtle : '#EFEAE1',
    input: dark ? theme.backgroundElement : '#F5F1EA',
    inputBorder: dark ? theme.borderSubtle : '#ECE6DD',
    chip: dark ? theme.backgroundElement : '#F5F1EA',
    chipBorder: dark ? theme.borderSubtle : '#E8E2D8',
    chipSelected: dark ? theme.text : '#191919',
    chipOn: dark ? theme.background : '#FAF9F6',
    accent: theme.accent,
  };
  const normalizedUsername = username.trim().toLowerCase();
  const usernameStatus: UsernameStatus = !normalizedUsername
    ? 'idle'
    : !USERNAME_PATTERN.test(normalizedUsername)
      ? 'invalid'
      : normalizedUsername === (user.username ?? '').toLowerCase()
        ? 'available'
        : usernameCheck?.username === normalizedUsername
          ? usernameCheck.status
          : 'checking';

  useEffect(() => {
    if (
      !normalizedUsername ||
      !USERNAME_PATTERN.test(normalizedUsername) ||
      normalizedUsername === (user.username ?? '').toLowerCase()
    ) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void api
        .checkUsernameAvailable(normalizedUsername)
        .then((result) => {
          if (active) {
            setUsernameCheck({
              username: normalizedUsername,
              status: result.available ? 'available' : 'taken',
            });
          }
        })
        .catch(() => {
          if (active) setUsernameCheck({ username: normalizedUsername, status: 'idle' });
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalizedUsername, user.username]);

  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    [],
  );

  const profileMutation = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMyProfile>[0]) => api.updateMyProfile(patch),
    onSuccess: async () => {
      setError(null);
      setSaved(true);
      hapticFeedback('success');
      await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
    },
    onError: (err: Error) => {
      setError(err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR);
    },
  });

  const handleSave = () => {
    if (!name.trim()) {
      setError(UI_MESSAGES.SETTINGS.NAME_REQUIRED);
      return;
    }
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setError(UI_MESSAGES.AUTH.USERNAME_INVALID);
      return;
    }
    if (usernameStatus === 'taken') {
      setError(UI_MESSAGES.AUTH.USERNAME_TAKEN);
      return;
    }
    setError(null);
    profileMutation.mutate({
      name: name.trim(),
      username: normalizedUsername,
      homeBase: homeBase.trim() || null,
      bio: bio.trim(),
      privateProfile,
      onboardingInterests: interests,
    });
  };

  const handleDiscard = () => {
    setName(user.name);
    setUsername(user.username ?? '');
    setHomeBase(user.homeBase ?? '');
    setBio(user.bio ?? '');
    setPrivateProfile(user.privateProfile ?? false);
    setInterests(user.onboardingInterests ?? []);
    setUsernameCheck(null);
    setError(null);
    setSaved(false);
    hapticFeedback('selection');
  };

  const toggleInterest = (key: OnboardingInterest) => {
    if (interests.includes(key)) {
      hapticFeedback('selection');
      setInterests(interests.filter((item) => item !== key));
      return;
    }
    if (interests.length >= PROFILE_INTERESTS_MAX) {
      hapticFeedback('warning');
      return;
    }
    hapticFeedback('selection');
    setInterests([...interests, key]);
  };

  const inputShell = [styles.inputShell, { backgroundColor: palette.input, borderColor: palette.inputBorder }];
  const usernameStatusNode =
    usernameStatus === 'available' ? (
      <View style={styles.statusRow}>
        <Ionicons name="checkmark-circle" size={14} color={theme.success} />
        <ThemedText type="small" style={[styles.statusText, { color: theme.success }]}>
          {P.USERNAME_AVAILABLE}
        </ThemedText>
      </View>
    ) : usernameStatus === 'checking' ? (
      <ThemedText type="small" themeColor="textSecondary" style={styles.statusText}>
        {P.USERNAME_CHECKING}
      </ThemedText>
    ) : usernameStatus === 'taken' ? (
      <ThemedText type="small" style={[styles.statusText, { color: theme.danger }]}>
        {P.USERNAME_TAKEN}
      </ThemedText>
    ) : null;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.banner, { backgroundColor: palette.input }]}>
          <Image
            source={user.bannerUrl ? { uri: user.bannerUrl } : FALLBACK_BANNER}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
          <View style={styles.bannerAction}>
            <PillButton
              compact
              variant="secondary"
              label={P.CHANGE_BANNER}
              leadingIcon={<Ionicons name="image-outline" size={15} color={theme.text} />}
              onPress={() => void pickBanner()}
              loading={uploading}
              backgroundColor={theme.surfaceCard}
              textColor={theme.text}
              style={{ borderWidth: 1, borderColor: theme.borderSubtle }}
            />
          </View>
        </View>

        <View style={styles.avatarRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={P.CHANGE_PHOTO}
            disabled={uploading}
            onPress={() => void pickAvatar()}
            style={[styles.avatarWrap, { borderColor: pageBackground }]}
          >
            <Avatar uri={user.avatarUrl} name={name || user.name} size={82} />
            <View style={[styles.cameraBadge, { backgroundColor: '#191919', borderColor: pageBackground }]}>
              <Ionicons name="camera" size={14} color="#FFFFFF" />
            </View>
          </Pressable>
          <PillButton
            compact
            variant="secondary"
            label={P.CHANGE_PHOTO}
            onPress={() => void pickAvatar()}
            loading={uploading}
            backgroundColor={theme.surfaceCard}
            textColor={theme.text}
            style={{ borderWidth: 1, borderColor: theme.borderSubtle }}
          />
        </View>

        <View style={styles.identity}>
          <ThemedText style={styles.identityName} numberOfLines={1}>
            {name.trim() || user.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.identityHandle} numberOfLines={1}>
            {`@${normalizedUsername || user.username || 'username'}${homeBase.trim() ? ` · ${homeBase.trim()}` : ''}`}
          </ThemedText>
        </View>
        {avatarError ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {avatarError}
          </ThemedText>
        ) : null}

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.field}>
            <FieldLabel label={P.DISPLAY_NAME} />
            <View style={inputShell}>
              <ThemedInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder={P.DISPLAY_NAME_PLACEHOLDER}
                maxLength={60}
                autoCapitalize="words"
                returnKeyType="next"
              />
            </View>
          </View>

          <View style={styles.field}>
            <FieldLabel label={P.USERNAME} right={usernameStatusNode} />
            <View style={inputShell}>
              <ThemedText style={[styles.prefix, { color: theme.textSecondary }]}>@</ThemedText>
              <ThemedInput
                style={[styles.input, styles.inputTight]}
                value={username}
                onChangeText={(text) =>
                  setUsername(text.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, ''))
                }
                placeholder={P.USERNAME_PLACEHOLDER}
                maxLength={20}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>
          </View>

          <View style={styles.field}>
            <FieldLabel label={P.HOME_BASE} />
            <View style={inputShell}>
              <Ionicons name="location-outline" size={16} color={theme.textSecondary} />
              <ThemedInput
                style={[styles.input, styles.inputTight]}
                value={homeBase}
                onChangeText={setHomeBase}
                placeholder={P.HOME_BASE_PLACEHOLDER}
                maxLength={80}
                returnKeyType="next"
              />
            </View>
          </View>

          <View style={styles.field}>
            <FieldLabel
              label={P.BIO}
              right={
                <ThemedText type="small" themeColor="textSecondary" style={styles.bioCounter}>
                  {P.BIO_COUNTER(bio.length, BIO_MAX)}
                </ThemedText>
              }
            />
            <View style={[inputShell, styles.textAreaShell]}>
              <ThemedInput
                style={[styles.input, styles.textArea]}
                value={bio}
                onChangeText={setBio}
                placeholder={P.BIO_PLACEHOLDER}
                maxLength={BIO_MAX}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
            </View>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.cardHead}>
            <ThemedText style={styles.cardTitle}>{P.INTERESTS}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.cardHint}>
              {P.INTERESTS_SELECTED(interests.length, PROFILE_INTERESTS_MAX)}
            </ThemedText>
          </View>
          <View style={styles.chips}>
            {INTEREST_OPTIONS.map(({ key, icon }) => {
              const selected = interests.includes(key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleInterest(key)}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      backgroundColor: selected ? palette.chipSelected : palette.chip,
                      borderColor: selected ? palette.chipSelected : palette.chipBorder,
                    },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Ionicons name={icon} size={14} color={selected ? palette.chipOn : theme.text} />
                  <ThemedText
                    type="smallBold"
                    style={[styles.chipLabel, { color: selected ? palette.chipOn : theme.text }]}
                  >
                    {ONBOARDING_INTEREST_LABELS[key]}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.listCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <ToggleRow
            icon="lock-closed-outline"
            title={P.PRIVATE_PROFILE}
            description={P.PRIVATE_PROFILE_HINT}
            value={privateProfile}
            onValueChange={setPrivateProfile}
            accent={palette.accent}
          />
        </View>

        {error ? (
          <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        ) : null}
        {saved ? (
          <View style={styles.savedRow}>
            <Ionicons name="checkmark-circle" size={15} color={theme.success} />
            <ThemedText type="small" style={{ color: theme.success }}>
              {P.SAVED}
            </ThemedText>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: pageBackground,
            borderTopColor: palette.divider,
            // Lift the actions above the floating tab bar on every safe-area
            // configuration (gesture and three-button navigation included).
            paddingBottom:
              Math.max(BottomTabInset, insets.bottom + 82) + Spacing.three,
          },
        ]}
      >
        <PillButton
          label={P.DISCARD}
          variant="ghost"
          onPress={handleDiscard}
          disabled={profileMutation.isPending}
          style={styles.discardButton}
        />
        <PillButton
          label={P.SAVE_CHANGES}
          onPress={handleSave}
          loading={profileMutation.isPending}
          leadingIcon={<Ionicons name="checkmark" size={17} color="#FFFFFF" />}
          backgroundColor={palette.accent}
          textColor="#FFFFFF"
          style={styles.saveButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.five,
  },
  banner: {
    height: 162,
    borderRadius: Radius.xl,
    overflow: 'hidden',
  },
  bannerAction: { position: 'absolute', right: Spacing.three, bottom: Spacing.three },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -36,
    paddingHorizontal: Spacing.one,
  },
  avatarWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identity: { gap: 2, marginTop: -Spacing.one },
  identityName: { fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  identityHandle: { fontSize: 12, lineHeight: 17 },

  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three + Spacing.half,
    gap: Spacing.three + Spacing.half,
  },
  listCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  field: { gap: Spacing.one + Spacing.half },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  label: { fontSize: 13, lineHeight: 18 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  statusText: { fontSize: 12, lineHeight: 16 },
  bioCounter: { fontSize: 12, lineHeight: 16 },

  inputShell: {
    minHeight: 52,
    borderRadius: Radius.md + 4,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  input: {
    flex: 1,
    paddingVertical: Spacing.three - Spacing.half,
    fontSize: 15,
    lineHeight: 20,
  },
  inputTight: { paddingLeft: 0 },
  prefix: { fontSize: 15, lineHeight: 20 },
  textAreaShell: { alignItems: 'flex-start', paddingVertical: Spacing.one },
  textArea: { minHeight: 86, paddingTop: Spacing.two + Spacing.half, paddingBottom: Spacing.two },

  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  cardTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  cardHint: { fontSize: 12, lineHeight: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  chipLabel: { fontSize: 13, lineHeight: 18 },

  savedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },

  footer: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two + Spacing.half,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  discardButton: { minWidth: 104 },
  saveButton: { flex: 1 },
});
