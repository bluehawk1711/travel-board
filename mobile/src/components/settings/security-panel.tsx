import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { ToggleRow } from '@/components/ui/toggle-row';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import type { AuthSession, AuthUser } from '@/lib/types';
import { UI_MESSAGES } from '@travel-board/shared';

const P = UI_MESSAGES.SETTINGS.SECURITY;

type IoniconName = ComponentProps<typeof Ionicons>['name'];

function relativeTime(iso: string): string {
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return P.JUST_NOW;
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return P.JUST_NOW;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return P.TIME_AGO(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return P.TIME_AGO(hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 30) return P.TIME_AGO(days, 'day');
  const months = Math.floor(days / 30);
  if (months < 12) return P.TIME_AGO(months, 'month');
  return P.TIME_AGO(Math.floor(months / 12), 'year');
}

function platformLabel(platform: string | null): string | null {
  if (!platform) return null;
  if (platform === 'ios') return 'iOS';
  if (platform === 'android') return 'Android';
  if (platform === 'web') return 'Web';
  return platform;
}

function deviceIcon(session: AuthSession): IoniconName {
  if (session.platform === 'web') return 'laptop-outline';
  const name = (session.deviceName ?? '').toLowerCase();
  if (name.includes('mac') || name.includes('book') || name.includes('pc')) {
    return 'laptop-outline';
  }
  return 'phone-portrait-outline';
}

function IconTile({ name, tint, bg, border }: { name: IoniconName; tint: string; bg: string; border?: string }) {
  return (
    <View
      style={[
        styles.iconTile,
        { backgroundColor: bg },
        border ? { borderWidth: 1, borderColor: border } : null,
      ]}
    >
      <Ionicons name={name} size={19} color={tint} />
    </View>
  );
}

export function SecurityPanel({
  user,
  onSignOut,
}: {
  user: AuthUser;
  onSignOut: () => Promise<void> | void;
}) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const palette = {
    card: theme.surfaceCard,
    border: dark ? theme.borderSubtle : '#E8E2D8',
    divider: dark ? theme.borderSubtle : '#EFEAE1',
    tile: dark ? theme.backgroundElement : '#F5F1EA',
    tileBorder: dark ? theme.borderSubtle : '#ECE6DD',
    input: dark ? theme.backgroundElement : '#F5F1EA',
    inputBorder: dark ? theme.borderSubtle : '#ECE6DD',
    accent: theme.accent,
    deleteCard: dark ? theme.surfaceCard : '#FBECEC',
    deleteBorder: dark ? theme.borderSubtle : '#F3DADA',
    deletePill: dark ? 'rgba(255, 163, 166, 0.16)' : '#F7DADA',
  };

  const sessionsQuery = useQuery({
    queryKey: queryKeys.sessions(),
    queryFn: api.getSessions,
  });
  const sessions = sessionsQuery.data?.sessions ?? [];
  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: () => {
      hapticFeedback('success');
      return queryClient.invalidateQueries({ queryKey: queryKeys.sessions() });
    },
    onError: () => {
      hapticFeedback('warning');
    },
  });

  const passwordReset = useMutation({
    mutationFn: () => api.forgotPassword(user.email),
    onSuccess: () => {
      hapticFeedback('success');
    },
    onError: () => {
      hapticFeedback('warning');
    },
  });

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const deleteAccount = useMutation({
    mutationFn: () => api.deleteMyAccount(deleteEmail.trim(), deletePassword || undefined),
    onSuccess: () => {
      void onSignOut();
    },
  });
  const dismissDeletion = () => {
    if (deleteAccount.isPending) return;
    setDeleteOpen(false);
    setDeleteEmail('');
    setDeletePassword('');
    deleteAccount.reset();
  };
  const canDelete = Boolean(
    user.email && deleteEmail.trim().toLowerCase() === user.email.toLowerCase(),
  );

  const hasPassword = user.hasPassword !== false;
  const passwordLabel = !hasPassword
    ? P.GOOGLE_ONLY
    : user.passwordChangedAt
      ? P.PASSWORD_UPDATED(relativeTime(user.passwordChangedAt))
      : P.PASSWORD_SET;
  const accountSummary = `${passwordLabel} · ${P.TWO_FACTOR_OFF}`;

  const resetError = passwordReset.error
    ? passwordReset.error instanceof ApiError
      ? passwordReset.error.message
      : UI_MESSAGES.COMMON.GENERIC_ERROR
    : null;
  const sessionsError = sessionsQuery.error
    ? sessionsQuery.error instanceof ApiError
      ? sessionsQuery.error.message
      : P.DEVICES_ERROR
    : null;
  const revokeError = revokeMutation.error
    ? revokeMutation.error instanceof ApiError
      ? revokeMutation.error.message
      : UI_MESSAGES.COMMON.GENERIC_ERROR
    : null;
  const deleteError = deleteAccount.error
    ? deleteAccount.error instanceof ApiError
      ? deleteAccount.error.message
      : UI_MESSAGES.COMMON.GENERIC_ERROR
    : null;

  const inputStyle = [
    styles.input,
    { backgroundColor: palette.input, borderColor: palette.inputBorder, color: theme.text },
  ];

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.six }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Account summary */}
        <View style={[styles.card, styles.summaryCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <IconTile
            name="shield-checkmark-outline"
            tint={theme.text}
            bg={palette.tile}
            border={palette.tileBorder}
          />
          <View style={styles.copy}>
            <ThemedText style={styles.email} numberOfLines={1}>
              {user.email}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.subline} numberOfLines={2}>
              {accountSummary}
            </ThemedText>
          </View>
        </View>

        {/* Sign-in & recovery */}
        <View style={styles.section}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
            {P.SIGN_IN_RECOVERY}
          </ThemedText>
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.resetRow}>
              <IconTile
                name="mail-outline"
                tint={theme.text}
                bg={palette.tile}
                border={palette.tileBorder}
              />
              <View style={styles.copy}>
                <ThemedText style={styles.rowTitle}>
                  {hasPassword ? P.RESET_TITLE : P.RESET_TITLE_GOOGLE}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.subline}>
                  {P.RESET_HINT}
                </ThemedText>
              </View>
            </View>
            <View style={styles.resetAction}>
              <PillButton
                label={hasPassword ? P.RESET_ACTION : P.RESET_ACTION_GOOGLE}
                onPress={() => passwordReset.mutate()}
                loading={passwordReset.isPending}
                leadingIcon={<Ionicons name="key-outline" size={16} color="#FFFFFF" />}
                backgroundColor={palette.accent}
                textColor="#FFFFFF"
              />
            </View>
            {passwordReset.isSuccess ? (
              <ThemedText type="small" style={[styles.feedback, { color: theme.success }]}>
                {P.RESET_SENT}
              </ThemedText>
            ) : null}
            {resetError ? (
              <ThemedText type="small" accessibilityRole="alert" style={[styles.feedback, { color: theme.danger }]}>
                {resetError}
              </ThemedText>
            ) : null}
            <View style={[styles.divider, { backgroundColor: palette.divider }]} />
            <ToggleRow
              icon="key-outline"
              title={P.TWO_FACTOR_TITLE}
              description={P.TWO_FACTOR_HINT}
              value={false}
              onValueChange={() => undefined}
              disabled
              accent={palette.accent}
            />
          </View>
        </View>

        {/* Active devices */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
              {P.ACTIVE_DEVICES}
            </ThemedText>
            {sessionsQuery.isPending ? null : (
              <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
                {P.ACTIVE_COUNT(sessions.length)}
              </ThemedText>
            )}
          </View>
          <View style={[styles.card, styles.devicesCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            {sessionsQuery.isPending ? (
              <View style={styles.devicesState}>
                <ActivityIndicator color={theme.textSecondary} />
              </View>
            ) : sessionsError ? (
              <View style={styles.devicesState}>
                <ThemedText type="small" themeColor="danger">{sessionsError}</ThemedText>
                <PillButton
                  compact
                  variant="secondary"
                  label={UI_MESSAGES.COMMON.RETRY}
                  onPress={() => void sessionsQuery.refetch()}
                  backgroundColor={palette.tile}
                  textColor={theme.text}
                />
              </View>
            ) : sessions.length === 0 ? (
              <View style={styles.devicesState}>
                <ThemedText type="small" themeColor="textSecondary">{P.DEVICES_EMPTY}</ThemedText>
              </View>
            ) : (
              sessions.map((session, index) => {
                const label = session.deviceName?.trim() || P.SESSION_FALLBACK;
                const meta = [platformLabel(session.platform), session.current ? P.ACTIVE_NOW : P.LAST_ACTIVE(relativeTime(session.lastUsedAt))]
                  .filter(Boolean)
                  .join(' · ');
                const revoking = revokeMutation.isPending && revokeMutation.variables === session.id;
                return (
                  <View key={session.id}>
                    {index > 0 ? (
                      <View style={[styles.rowDivider, { backgroundColor: palette.divider }]} />
                    ) : null}
                    <View style={styles.deviceRow}>
                      <IconTile
                        name={deviceIcon(session)}
                        tint={theme.text}
                        bg={palette.tile}
                        border={palette.tileBorder}
                      />
                      <View style={styles.copy}>
                        <View style={styles.deviceNameRow}>
                          <ThemedText style={styles.rowTitle} numberOfLines={1}>
                            {label}
                          </ThemedText>
                          {session.current ? (
                            <View style={[styles.thisDevice, { backgroundColor: palette.tile }]}>
                              <ThemedText type="small" themeColor="textSecondary" style={styles.thisDeviceText}>
                                {P.THIS_DEVICE}
                              </ThemedText>
                            </View>
                          ) : null}
                        </View>
                        <ThemedText type="small" themeColor="textSecondary" style={styles.subline} numberOfLines={1}>
                          {meta}
                        </ThemedText>
                      </View>
                      {session.current ? null : (
                        <PillButton
                          compact
                          variant="secondary"
                          label={P.REVOKE}
                          onPress={() => revokeMutation.mutate(session.id)}
                          loading={revoking}
                          disabled={revokeMutation.isPending && !revoking}
                          backgroundColor={palette.tile}
                          textColor={theme.text}
                          style={styles.revokeButton}
                        />
                      )}
                    </View>
                  </View>
                );
              })
            )}
            {revokeError ? (
              <ThemedText type="small" accessibilityRole="alert" style={[styles.devicesNote, { color: theme.danger }]}>
                {revokeError}
              </ThemedText>
            ) : null}
          </View>
        </View>

        {/* Sign out */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={P.SIGN_OUT}
          onPress={() => {
            hapticFeedback('selection');
            void onSignOut();
          }}
          style={({ pressed }) => [
            styles.signOutRow,
            { backgroundColor: palette.card, borderColor: palette.border },
            pressed && styles.pressed,
          ]}
        >
          <IconTile name="log-out-outline" tint={theme.accent} bg={palette.tile} />
          <ThemedText style={[styles.signOutLabel, { color: theme.accent }]}>{P.SIGN_OUT}</ThemedText>
          <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
        </Pressable>

        {/* Delete account */}
        <View style={[styles.card, styles.deleteCard, { backgroundColor: palette.deleteCard, borderColor: palette.deleteBorder }]}>
          <View style={styles.copy}>
            <ThemedText style={[styles.deleteTitle, { color: theme.danger }]}>{P.DELETE_TITLE}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.subline}>
              {P.DELETE_HINT}
            </ThemedText>
          </View>
          <PillButton
            compact
            variant="secondary"
            label={P.DELETE_ACTION}
            onPress={() => setDeleteOpen(true)}
            backgroundColor={palette.deletePill}
            textColor={theme.danger}
            style={styles.deleteButton}
          />
        </View>

        <ThemedText type="small" themeColor="textSecondary" style={styles.version}>
          {P.VERSION}
        </ThemedText>
      </ScrollView>

      <AppSheet visible={deleteOpen} title={P.DELETE_SHEET_TITLE} onClose={dismissDeletion}>
        <ThemedText themeColor="textSecondary">{P.DELETE_SHEET_BODY}</ThemedText>
        <ThemedInput
          style={inputStyle}
          value={deleteEmail}
          onChangeText={setDeleteEmail}
          accessibilityLabel={P.DELETE_EMAIL_LABEL}
          placeholder={P.DELETE_EMAIL_LABEL}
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
          accessibilityLabel={P.DELETE_PASSWORD_LABEL}
          placeholder={P.DELETE_PASSWORD_LABEL}
          placeholderTextColor={theme.textSecondary}
          secureTextEntry
          maxLength={72}
        />
        {deleteError ? (
          <ThemedText accessibilityRole="alert" style={{ color: theme.danger }}>
            {deleteError}
          </ThemedText>
        ) : null}
        <PillButton
          label={P.DELETE_CONFIRM_ACTION}
          loading={deleteAccount.isPending}
          disabled={!canDelete}
          onPress={() => deleteAccount.mutate()}
        />
        <PillButton
          label={UI_MESSAGES.COMMON.CANCEL}
          variant="ghost"
          disabled={deleteAccount.isPending}
          onPress={dismissDeletion}
        />
      </AppSheet>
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
    gap: Spacing.three + Spacing.half,
  },
  section: { gap: Spacing.two },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  sectionLabel: { fontSize: 12, lineHeight: 16, letterSpacing: 0.1 },

  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three + Spacing.half,
  },
  copy: { flex: 1, gap: 2 },
  email: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  subline: { fontSize: 12, lineHeight: 16 },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', flexShrink: 1 },

  iconTile: {
    width: 42,
    height: 42,
    borderRadius: Radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },

  resetRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three - Spacing.half,
  },
  resetAction: { paddingHorizontal: Spacing.three + Spacing.half },
  feedback: { paddingHorizontal: Spacing.three + Spacing.half, paddingTop: Spacing.two, fontSize: 12, lineHeight: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginTop: Spacing.three },
  rowDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three + Spacing.half },

  devicesCard: { paddingBottom: 0 },
  devicesState: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingVertical: Spacing.four,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingVertical: Spacing.three,
  },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  thisDevice: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: 1,
  },
  thisDeviceText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  revokeButton: { minWidth: 74 },
  devicesNote: { paddingHorizontal: Spacing.three + Spacing.half, paddingBottom: Spacing.three, fontSize: 12, lineHeight: 16 },

  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingVertical: Spacing.three - Spacing.half,
  },
  signOutLabel: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  pressed: { opacity: 0.82 },

  deleteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three + Spacing.half,
  },
  deleteTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  deleteButton: { minWidth: 72 },
  version: { textAlign: 'center', marginTop: Spacing.one, fontSize: 12, lineHeight: 16 },

  input: {
    borderWidth: 1,
    borderRadius: Radius.md + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 15,
  },
});
