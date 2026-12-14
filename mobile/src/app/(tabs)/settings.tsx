import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import type { ComponentProps } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Dissolve, Reveal } from '@/components/premium/motion';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAvatarUpload } from '@/hooks/use-avatar-upload';
import { api, ApiError } from '@/lib/api';
import { BUILD_DEFAULT_API_URL, normalizeApiUrl, useApiUrl, useApiUrlStore } from '@/lib/api-url-store';
import { useAuthStore } from '@/lib/auth-store';
import { disconnectSocket } from '@/lib/socket';
import { useThemeStore } from '@/lib/theme-store';
import {
  hapticFeedback,
  loadHapticsPreference,
  setHapticsPreference,
} from '@/lib/haptics';
import { UI_MESSAGES, type NotificationPreferenceKey } from '@travel-board/shared';
import { queryKeys } from '@/lib/query-keys';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

/** Rounded tinted tile that gives every row a premium icon anchor. */
function IconTile({ name, tint, bg }: { name: IoniconName; tint: string; bg: string }) {
  return (
    <View style={[styles.iconTile, { backgroundColor: bg }]}>
      <Ionicons name={name} size={16} color={tint} />
    </View>
  );
}

/** Section card: uppercase title with icon, grouped rows inside. */
function SectionCard({
  icon,
  title,
  delay = 0,
  children,
}: {
  icon: IoniconName;
  title: string;
  delay?: number;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Reveal delay={delay}>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
        ]}
      >
        <View style={styles.sectionHead}>
          <IconTile name={icon} tint={theme.primary} bg={theme.backgroundElement} />
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.cardTitle}>
            {title.toUpperCase()}
          </ThemedText>
        </View>
        {children}
      </View>
    </Reveal>
  );
}

type SettingsPanel = 'profile' | 'security' | 'notifications' | 'appearance' | 'connection' | 'about';

function SettingsGroup({ label, rows }: {
  label: string;
  rows: { label: string; icon: IoniconName; detail?: string; onPress: () => void }[];
}) {
  const theme = useTheme();
  return (
    <View style={styles.menuGroup}>
      <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
      <View style={[styles.menuCard, { backgroundColor: theme.surfaceCard }]}>
        {rows.map((row, index) => (
          <Pressable
            key={row.label}
            accessibilityRole="button"
            onPress={row.onPress}
            style={({ pressed }) => [styles.menuRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.borderSubtle }, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name={row.icon} size={21} color={theme.text} />
            <ThemedText type="default" style={styles.menuLabel}>{row.label}</ThemedText>
            {row.detail ? <ThemedText type="small" themeColor="textSecondary">{row.detail}</ThemedText> : null}
            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const signOut = useAuthStore((state) => state.signOut);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const user = meQuery.data?.user;

  const [panel, setPanel] = useState<SettingsPanel | null>(null);
  const [name, setName] = useState(user?.name ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [privateProfile, setPrivateProfile] = useState(user?.privateProfile ?? false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pickAvatar, pickBanner, uploading, error: avatarError } = useAvatarUpload();

  const seededRef = useRef(false);
  useEffect(() => {
    if (user && !seededRef.current) {
      seededRef.current = true;
      setName(user.name);
      setBio(user.bio ?? '');
      setPrivateProfile(user.privateProfile ?? false);
    }
  }, [user]);

  useEffect(() => () => {
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
  }, []);

  const profileMutation = useMutation({
    mutationFn: (patch: { name: string; bio?: string; privateProfile?: boolean }) => api.updateMyProfile(patch),
    onSuccess: async () => {
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
      if (user) await queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
    },
    onError: (err: Error) => {
      setError(err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR);
    },
  });
  const saving = profileMutation.isPending;

  const handleSave = useCallback(() => {
    if (!name.trim()) {
      setError(UI_MESSAGES.SETTINGS.NAME_REQUIRED);
      return;
    }
    setError(null);
    profileMutation.mutate({ name: name.trim(), bio: bio.trim(), privateProfile });
  }, [name, bio, privateProfile, profileMutation]);

  const handleAvatarUpload = pickAvatar;

  const handleSignOut = useCallback(async () => {
    await signOut();
    queryClient.clear();
    router.replace('/(auth)/sign-in');
  }, [queryClient, router, signOut]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const deleteAccount = useMutation({
    mutationFn: () => api.deleteMyAccount(deleteEmail.trim(), deletePassword || undefined),
    onSuccess: handleSignOut,
  });
  const dismissDeletion = () => {
    if (deleteAccount.isPending) return;
    setDeleteOpen(false);
    setDeleteEmail('');
    setDeletePassword('');
    deleteAccount.reset();
  };
  const canDelete = Boolean(user?.email && deleteEmail.trim().toLowerCase() === user.email.toLowerCase());

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text },
  ];

  const settingsQuery = useQuery({ queryKey: queryKeys.settings(), queryFn: api.getSettings });
  const settings = settingsQuery.data;
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);

  useEffect(() => {
    let mounted = true;
    void loadHapticsPreference().then((enabled) => {
      if (mounted) setHapticsEnabled(enabled);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Appearance: apply the mode locally first (instant, survives restarts via
  // AsyncStorage), then mirror it to the server-side settings row.
  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);
  const themeAdoptedRef = useRef(false);

  useEffect(() => {
    // Adopt the saved server value once per load so logging in elsewhere
    // keeps the same appearance; chip presses already keep store + cache in
    // sync themselves (the guard stops the old server value from reverting
    // a press made before this query resolved).
    const serverMode = settings?.themeMode;
    if (serverMode && !themeAdoptedRef.current) {
      themeAdoptedRef.current = true;
      if (serverMode !== themeMode) void setThemeMode(serverMode);
    }
  }, [settings?.themeMode, themeMode, setThemeMode]);

  const settingsMutation = useMutation({
    mutationFn: (patch: NonNullable<Parameters<typeof api.updateSettings>[0]>) => api.updateSettings(patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.settings(), updated);
      setSettingsError(null);
      setSettingsSaved(true);
      savedTimerRef.current = setTimeout(() => setSettingsSaved(false), 2000);
    },
    onError: (err: Error) => {
      setSettingsError(err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR);
    },
  });
  const settingsSaving = settingsMutation.isPending;

  const saveSettings = useCallback(
    (patch: Parameters<typeof api.updateSettings>[0]) => settingsMutation.mutate(patch),
    [settingsMutation],
  );

  // Connection: runtime API base URL override (available in dev + release).
  const currentApiUrl = useApiUrl();
  const setApiUrl = useApiUrlStore((state) => state.setUrl);
  const [apiUrlDraft, setApiUrlDraft] = useState('');
  const [apiUrlError, setApiUrlError] = useState<string | null>(null);
  const [apiUrlSaved, setApiUrlSaved] = useState(false);
  const apiUrlSeededRef = useRef(false);

  useEffect(() => {
    if (!apiUrlSeededRef.current) {
      apiUrlSeededRef.current = true;
      setApiUrlDraft(currentApiUrl);
    }
  }, [currentApiUrl]);

  // A URL change invalidates everything fetched from the old host: drop the
  // query cache and tear down the socket so the next use reconnects fresh.
  const applyUrlChange = useCallback(async (draft: string) => {
    if (draft.trim() && !normalizeApiUrl(draft)) {
      setApiUrlError(UI_MESSAGES.SETTINGS.API_URL_INVALID);
      return;
    }
    setApiUrlError(null);
    await setApiUrl(draft);
    disconnectSocket();
    queryClient.clear();
    setApiUrlSaved(true);
    savedTimerRef.current = setTimeout(() => setApiUrlSaved(false), 2000);
  }, [setApiUrl, queryClient]);

  const saveApiUrl = useCallback(
    () => void applyUrlChange(apiUrlDraft),
    [applyUrlChange, apiUrlDraft],
  );

  const resetApiUrl = useCallback(() => {
    setApiUrlDraft(BUILD_DEFAULT_API_URL);
    return applyUrlChange('');
  }, [applyUrlChange]);

  const passwordReset = useMutation({ mutationFn: api.forgotPassword });
  const panelTitles: Record<SettingsPanel, string> = {
    profile: 'Manage Profile', security: 'Password & Security', notifications: 'Notifications',
    appearance: 'Appearance', connection: 'Connection & diagnostics', about: 'About Outscout',
  };

  useFocusEffect(useCallback(() => {
    if (!panel) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPanel(null);
      return true;
    });
    return () => subscription.remove();
  }, [panel]));

  if (!panel) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
        <ScreenHeader title="Settings" divider />
        <ScrollView contentContainerStyle={styles.menuContent} showsVerticalScrollIndicator={false}>
          <Pressable accessibilityRole="button" accessibilityLabel="Manage Profile" onPress={() => setPanel('profile')} style={[styles.menuProfile, { backgroundColor: theme.surfaceCard }]}>
            <Avatar uri={user?.avatarUrl} name={user?.name} size={66} />
            <View style={styles.profileText}>
              <ThemedText type="subtitle" style={styles.profileName}>{user?.name ?? 'Profile'}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{user?.email}</ThemedText>
            </View>
          </Pressable>
          <SettingsGroup label="Account" rows={[
            { label: 'Manage Profile', icon: 'person-circle-outline', onPress: () => setPanel('profile') },
            { label: 'Password & Security', icon: 'lock-closed-outline', onPress: () => setPanel('security') },
            { label: 'Notifications', icon: 'notifications-outline', onPress: () => setPanel('notifications') },
          ]} />
          <SettingsGroup label="Preferences" rows={[
            { label: 'About Outscout', icon: 'information-circle-outline', onPress: () => setPanel('about') },
            { label: 'Theme', icon: 'contrast-outline', detail: themeMode === 'SYSTEM' ? 'System' : themeMode === 'DARK' ? 'Dark' : 'Light', onPress: () => setPanel('appearance') },
          ]} />
          <SettingsGroup label="Support" rows={[
            { label: 'Contact support', icon: 'help-circle-outline', onPress: () => void Linking.openURL('mailto:support@travelboard.app').catch(() => undefined) },
            { label: 'Connection & diagnostics', icon: 'pulse-outline', onPress: () => setPanel('connection') },
          ]} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {/* Sticky premium top bar */}
        <ScreenHeader title={panelTitles[panel]} onBack={() => setPanel(null)} divider />

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {panel === 'profile' ? <Reveal>
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                Shadows.card,
              ]}
            >
              <Dissolve style={styles.heroBand} color={theme.primary} speed={0.35} intensity={0.8}>
                <View style={{ flex: 1 }} />
              </Dissolve>

              <View style={styles.profileRow}>
                <Pressable onPress={handleAvatarUpload} style={styles.avatarWrap}>
                  <View style={[styles.avatarRing, { borderColor: theme.primary, backgroundColor: theme.surfaceCard }]}>
                    <Avatar uri={user?.avatarUrl} name={user?.name} size={64} />
                  </View>
                  <View style={[styles.cameraBadge, { backgroundColor: theme.primary, borderColor: theme.surfaceCard }]}>
                    <Ionicons name="camera" size={13} color={theme.onPrimary} />
                  </View>
                </Pressable>
                <View style={styles.profileText}>
                  <ThemedText type="subtitle" style={styles.profileName} numberOfLines={1}>
                    {user?.name ?? '…'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {user?.email ?? ''}
                  </ThemedText>
                  <Pressable onPress={handleAvatarUpload} hitSlop={6}>
                    <ThemedText type="smallBold" style={{ color: theme.primary, marginTop: 2 }}>
                      Change photo
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
              <PillButton label="Change profile banner" variant="secondary" onPress={() => void pickBanner()} loading={uploading} />
              {avatarError ? (
                <ThemedText type="small" style={{ color: theme.danger }}>{avatarError}</ThemedText>
              ) : null}

              <View style={styles.field}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.fieldLabel}>
                  NAME
                </ThemedText>
                <ThemedInput
                  style={inputStyle}
                  placeholder="Name"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="words"
                  value={name}
                  onChangeText={setName}
                />
              </View>

              <View style={[styles.privacyRow, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }]}>
                <View style={styles.privacyCopy}>
                  <ThemedText type="smallBold">Private profile</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">Only approved followers can see your profile details, follower lists and public boards. Existing followers keep access.</ThemedText>
                </View>
                <Switch
                  accessibilityLabel="Private profile"
                  value={privateProfile}
                  onValueChange={setPrivateProfile}
                  trackColor={{ false: theme.borderSubtle, true: theme.primary }}
                  thumbColor={theme.surfaceCard}
                />
              </View>
              <View style={styles.field}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.fieldLabel}>
                  BIO
                </ThemedText>
                <ThemedInput
                  style={[inputStyle, styles.textArea]}
                  placeholder="Tell travelers about yourself (optional)"
                  placeholderTextColor={theme.textSecondary}
                  multiline
                  numberOfLines={3}
                  value={bio}
                  onChangeText={setBio}
                />
              </View>

              {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
              {saved ? (
                <View style={styles.savedRow}>
                  <Ionicons name="checkmark-circle" size={15} color={theme.tertiary} />
                  <ThemedText type="small" style={{ color: theme.tertiary }}>{UI_MESSAGES.SETTINGS.SAVED}</ThemedText>
                </View>
              ) : null}

              <Pressable
                onPress={handleSave}
                disabled={saving}
                style={[
                  styles.primaryButton,
                  { backgroundColor: theme.primary },
                  !saving && Shadows.fab,
                  saving && styles.disabled,
                ]}
              >
                {saving ? (
                  <ActivityIndicator color={theme.onPrimary} />
                ) : (
                  <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Save changes</ThemedText>
                )}
              </Pressable>
            </View>
          </Reveal> : null}

          {panel === 'appearance' ? <SectionCard icon="color-palette-outline" title="Appearance" delay={60}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.rowLabel}>
              Theme
            </ThemedText>
            <View style={styles.chipRow}>
              {(['SYSTEM', 'LIGHT', 'DARK'] as const).map((mode) => (
                <Chip
                  key={mode}
                  label={mode === 'SYSTEM' ? 'System' : mode === 'LIGHT' ? 'Light' : 'Dark'}
                  active={themeMode === mode}
                  disabled={settingsSaving}
                  onPress={() => {
                    themeAdoptedRef.current = true;
                    void setThemeMode(mode);
                    void saveSettings({ themeMode: mode });
                  }}
                />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.rowLabel}>
              Currency
            </ThemedText>
            <View style={styles.chipRow}>
              {['USD', 'EUR', 'GBP', 'JPY', 'INR'].map((code) => (
                <Chip
                  key={code}
                  label={code}
                  active={(settings?.currency ?? 'USD') === code}
                  disabled={settingsSaving}
                  onPress={() => void saveSettings({ currency: code })}
                />
              ))}
            </View>
            <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} />
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: hapticsEnabled }}
              onPress={() => {
                const next = !hapticsEnabled;
                setHapticsEnabled(next);
                void setHapticsPreference(next);
                if (next) hapticFeedback('success');
              }}
              style={styles.toggleRow}
            >
              <View style={styles.toggleLabel}>
                <IconTile name="phone-portrait-outline" tint={theme.textSecondary} bg={theme.backgroundElement} />
                <View>
                  <ThemedText type="smallBold">Haptic feedback</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                    Touch feedback for key actions
                  </ThemedText>
                </View>
              </View>
              <View
                style={[
                  styles.toggle,
                  { backgroundColor: hapticsEnabled ? theme.primary : theme.backgroundElement },
                ]}
              >
                <View
                  style={[
                    styles.toggleKnob,
                    hapticsEnabled && styles.toggleKnobOn,
                    { backgroundColor: hapticsEnabled ? theme.onPrimary : theme.textSecondary },
                  ]}
                />
              </View>
            </Pressable>
            {settingsSaved ? (
              <View style={styles.savedRow}>
                <Ionicons name="checkmark-circle" size={15} color={theme.tertiary} />
                <ThemedText type="small" style={{ color: theme.tertiary }}>Preferences saved</ThemedText>
              </View>
            ) : null}
          </SectionCard> : null}

          {panel === 'notifications' ? <SectionCard icon="notifications-outline" title="Notifications" delay={120}>
            {([
              { key: 'notificationsEnabled' as const, label: 'Push notifications', hint: 'Trip updates and mentions', icon: 'notifications-outline' as const },
              { key: 'emailUpdates' as const, label: 'Email updates', hint: 'Weekly discovery digest', icon: 'mail-outline' as const },
            ]).map(({ key, label, hint, icon }, i) => (
              <View key={key}>
                {i > 0 ? <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} /> : null}
                <Pressable
                  onPress={() => settings && void saveSettings({ [key]: !settings[key] })}
                  disabled={settingsSaving || !settings}
                  style={styles.toggleRow}
                >
                  <View style={styles.toggleLabel}>
                    <IconTile name={icon} tint={theme.textSecondary} bg={theme.backgroundElement} />
                    <View>
                      <ThemedText type="smallBold">{label}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                        {hint}
                      </ThemedText>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.toggle,
                      { backgroundColor: settings && settings[key] ? theme.primary : theme.backgroundElement },
                    ]}
                  >
                    <View
                      style={[
                        styles.toggleKnob,
                        settings?.[key] && styles.toggleKnobOn,
                        { backgroundColor: settings && settings[key] ? theme.onPrimary : theme.textSecondary },
                      ]}
                    />
                  </View>
                </Pressable>
              </View>
            ))}
            <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} />
            <ThemedText type="smallBold" style={styles.notificationGroupTitle}>
              Push categories
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
              These switches control push alerts. Inbox notifications remain available in the app.
            </ThemedText>
            {([
              { key: 'boardActivity', label: 'Board activity', hint: 'Likes, saves and comments' },
              { key: 'boardInvitations', label: 'Board invitations', hint: 'Invitations to collaborate' },
              { key: 'messages', label: 'Messages', hint: 'New group and direct messages' },
              { key: 'mentions', label: 'Mentions', hint: 'When someone mentions you' },
              { key: 'announcements', label: 'Announcements', hint: 'Pinned and important board updates' },
              { key: 'polls', label: 'Polls', hint: 'New polls and voting activity' },
              { key: 'checklistAssignments', label: 'Checklists', hint: 'Shared checklist changes' },
              { key: 'placeChanges', label: 'Place changes', hint: 'Places added or updated' },
              { key: 'itineraryUpdates', label: 'Itinerary updates', hint: 'Schedule changes' },
              { key: 'tripReminders', label: 'Trip reminders', hint: 'Upcoming trip dates' },
              { key: 'socialFollows', label: 'Social follows', hint: 'New followers and board followers' },
            ] satisfies { key: NotificationPreferenceKey; label: string; hint: string }[]).map(({ key, label, hint }, index) => {
              const enabled = settings?.notificationPreferences?.[key] ?? true;
              return (
                <View key={key}>
                  {index > 0 ? <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} /> : null}
                  <Pressable
                    onPress={() => settings && void saveSettings({
                      notificationPreferences: {
                        [key]: !enabled,
                      },
                    })}
                    disabled={settingsSaving || !settings || !settings.notificationsEnabled}
                    style={[styles.toggleRow, !settings?.notificationsEnabled && { opacity: 0.55 }]}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: enabled, disabled: !settings?.notificationsEnabled }}
                  >
                    <View style={styles.toggleLabel}>
                      <View>
                        <ThemedText type="smallBold">{label}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                          {hint}
                        </ThemedText>
                      </View>
                    </View>
                    <View
                      style={[
                        styles.toggle,
                        { backgroundColor: enabled && settings?.notificationsEnabled ? theme.primary : theme.backgroundElement },
                      ]}
                    >
                      <View
                        style={[
                          styles.toggleKnob,
                          enabled && settings?.notificationsEnabled && styles.toggleKnobOn,
                          { backgroundColor: enabled && settings?.notificationsEnabled ? theme.onPrimary : theme.textSecondary },
                        ]}
                      />
                    </View>
                  </Pressable>
                </View>
              );
            })}
            {settingsError ? (
              <ThemedText accessibilityRole="alert" style={{ color: theme.danger }}>
                {settingsError}
              </ThemedText>
            ) : null}
            {settingsSaved ? (
              <View style={styles.savedRow}>
                <Ionicons name="checkmark-circle" size={15} color={theme.tertiary} />
                <ThemedText type="small" style={{ color: theme.tertiary }}>
                  Preferences saved
                </ThemedText>
              </View>
            ) : null}
          </SectionCard> : null}

          {panel === 'connection' ? <>
          <SectionCard icon="git-network-outline" title={UI_MESSAGES.SETTINGS.CONNECTION} delay={150}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.rowLabel}>
              {UI_MESSAGES.SETTINGS.API_URL_LABEL}
            </ThemedText>
            <ThemedInput
              style={inputStyle}
              value={apiUrlDraft}
              onChangeText={(text) => {
                setApiUrlDraft(text);
                setApiUrlError(null);
              }}
              placeholder={BUILD_DEFAULT_API_URL}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
            />
            <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
              {UI_MESSAGES.SETTINGS.API_URL_HINT}
            </ThemedText>
            {apiUrlError ? (
              <ThemedText type="small" style={{ color: theme.danger }}>{apiUrlError}</ThemedText>
            ) : null}
            {apiUrlSaved ? (
              <View style={styles.savedRow}>
                <Ionicons name="checkmark-circle" size={15} color={theme.tertiary} />
                <ThemedText type="small" style={{ color: theme.tertiary }}>
                  {UI_MESSAGES.SETTINGS.API_URL_SAVED}
                </ThemedText>
              </View>
            ) : null}
            <View style={styles.buttonRow}>
              <PillButton label={UI_MESSAGES.SETTINGS.API_URL_SAVE} onPress={saveApiUrl} style={styles.flexButton} />
              <PillButton
                label={UI_MESSAGES.SETTINGS.API_URL_RESET}
                variant="ghost"
                onPress={resetApiUrl}
                style={styles.flexButton}
              />
            </View>
          </SectionCard>

          {/* Diagnostics */}
          <SectionCard icon="pulse-outline" title={UI_MESSAGES.SETTINGS.DIAGNOSTICS} delay={180}>
            <Pressable
              onPress={() => router.push('/logs')}
              style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.toggleLabel}>
                <IconTile name="document-text-outline" tint={theme.textSecondary} bg={theme.backgroundElement} />
                <View>
                  <ThemedText type="smallBold">{UI_MESSAGES.SETTINGS.VIEW_LOGS}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                    {UI_MESSAGES.SETTINGS.LOGS_HINT}
                  </ThemedText>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
            </Pressable>
          </SectionCard>

          </> : null}
          {panel === 'about' ? <SectionCard icon="information-circle-outline" title="About" delay={210}>
            {[
              { label: 'Privacy Policy', icon: 'lock-closed-outline' as const, href: '/legal/privacy' as const },
              { label: 'Terms & Conditions', icon: 'document-text-outline' as const, href: '/legal/terms' as const },
            ].map((row, i) => (
              <View key={row.label}>
                {i > 0 ? <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} /> : null}
                <Pressable
                  onPress={() => router.push(row.href)}
                  style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}
                >
                  <View style={styles.toggleLabel}>
                    <IconTile name={row.icon} tint={theme.textSecondary} bg={theme.backgroundElement} />
                    <ThemedText type="smallBold">{row.label}</ThemedText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                </Pressable>
              </View>
            ))}
          </SectionCard> : null}

          {panel === 'security' && user ? (
            <SectionCard icon="shield-outline" title="Password & security" delay={225}>
              <PillButton label="Email a password reset link" onPress={() => passwordReset.mutate(user.email)} loading={passwordReset.isPending} />
              {passwordReset.isSuccess ? <ThemedText type="small" themeColor="textSecondary">Check your inbox for a password reset link.</ThemedText> : null}
              {passwordReset.error ? <ThemedText type="small" accessibilityRole="alert" themeColor="danger">{passwordReset.error.message}</ThemedText> : null}

              <PillButton label="Delete account" variant="ghost" onPress={() => setDeleteOpen(true)} />
            </SectionCard>
          ) : null}

          {/* Sign out */}
          {panel === 'security' ? <Reveal delay={240}>
            <Pressable
              onPress={handleSignOut}
              style={({ pressed }) => [
                styles.signOutRow,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                pressed && { opacity: 0.7 },
              ]}
            >
              <IconTile name="log-out-outline" tint={theme.danger} bg={theme.backgroundElement} />
              <ThemedText type="smallBold" style={{ color: theme.danger }}>
                Sign out
              </ThemedText>
            </Pressable>
            <ThemedText type="small" themeColor="textSecondary" style={styles.version}>
              Outscout · v1.0.0
            </ThemedText>
          </Reveal> : null}
        </ScrollView>
      </SafeAreaView>
      <AppSheet visible={deleteOpen} title="Delete your account" onClose={dismissDeletion}>
        <ThemedText themeColor="textSecondary">
          Your account and the boards you own will be permanently deleted. Enter your email and your password if you use one.
        </ThemedText>
        <ThemedInput
          style={inputStyle}
          value={deleteEmail}
          onChangeText={setDeleteEmail}
          accessibilityLabel="Confirm email address"
          placeholder="Confirm email address"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          maxLength={254}
        />
        <ThemedInput
          style={inputStyle}
          value={deletePassword}
          onChangeText={setDeletePassword}
          accessibilityLabel="Current password"
          placeholder="Current password (if you use one)"
          placeholderTextColor={theme.textSecondary}
          secureTextEntry
          maxLength={72}
        />
        {deleteAccount.error ? (
          <ThemedText accessibilityRole="alert" style={{ color: theme.danger }}>{deleteAccount.error.message}</ThemedText>
        ) : null}
        <PillButton label="Permanently delete account" loading={deleteAccount.isPending} disabled={!canDelete} onPress={() => deleteAccount.mutate()} />
        <PillButton label="Cancel" variant="ghost" disabled={deleteAccount.isPending} onPress={dismissDeletion} />
      </AppSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  menuContent: { width: '100%', maxWidth: 580, alignSelf: 'center', padding: 14, gap: 21, paddingBottom: 106 },
  menuProfile: { flexDirection: 'row', alignItems: 'center', gap: 15, borderRadius: 17, padding: 16 },
  menuGroup: { gap: 8 },
  menuCard: { borderRadius: 15, paddingHorizontal: 14, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  menuLabel: { flex: 1 },

  screen: { flex: 1 },
  safe: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: MaxContentWidth },

  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },

  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
    overflow: 'hidden',
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cardTitle: { letterSpacing: 0.8, fontSize: 11 },
  iconTile: {
    width: 30,
    height: 30,
    borderRadius: Radius.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroBand: {
    height: 72,
    marginHorizontal: -Spacing.four,
    marginTop: -Spacing.four,
    overflow: 'hidden',
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginTop: -34 },
  avatarWrap: { width: 72, height: 72 },
  avatarRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  profileText: { flex: 1, gap: 2 },
  profileName: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },

  field: { gap: Spacing.one },
  fieldLabel: { letterSpacing: 0.6, fontSize: 10 },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three },
  privacyCopy: { flex: 1, gap: Spacing.half },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 15,
  },
  textArea: { minHeight: 76, textAlignVertical: 'top' },
  primaryButton: {
    borderRadius: Radius.full,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.one,
  },
  disabled: { opacity: 0.5 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  buttonRow: { flexDirection: 'row', gap: Spacing.two },
  flexButton: { flex: 1 },

  rowLabel: { marginBottom: -Spacing.one, letterSpacing: 0.3 },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  hr: { height: StyleSheet.hairlineWidth },
  notificationGroupTitle: {
    marginTop: Spacing.one,
    marginBottom: -Spacing.half,
    letterSpacing: 0.2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.one + Spacing.half,
    gap: Spacing.two,
  },
  toggleLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.one + Spacing.half,
  },
  toggle: { width: 46, height: 28, borderRadius: 999, padding: 3, justifyContent: 'center' },
  toggleKnob: { width: 22, height: 22, borderRadius: 11 },
  toggleKnobOn: { alignSelf: 'flex-end' },

  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingVertical: Spacing.three + Spacing.half,
  },
  version: { textAlign: 'center', marginTop: Spacing.two },
});
