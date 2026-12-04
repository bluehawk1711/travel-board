import { ThemedInput } from '@/components/ui/themed-input';
import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { useMutation } from '@tanstack/react-query';
import { REPORT_REASONS, UI_MESSAGES, type ReportReason } from '@travel-board/shared';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useToastStore } from '@/lib/toast-store';

const messages = UI_MESSAGES.REPORTS;

export function BoardReportSheet({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const showToast = useToastStore((state) => state.showToast);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const report = useMutation({
    mutationFn: (value: ReportReason) => api.reportBoard(boardId, value, details),
    onSuccess: () => {
      showToast(messages.SENT, 'success');
      onClose();
    },
  });

  return (
    <Host matchContents>
      <BottomSheet isPresented onDismiss={onClose} snapPoints={['full']} containerColor={theme.background}>
        <RNHostView>
          <KeyboardAvoidingView style={styles.panel} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.content, { paddingBottom: bottom + Spacing.four }]}
            >
              <ThemedText type="subtitle" accessibilityRole="header">{messages.TITLE}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{messages.DESCRIPTION}</ThemedText>
              <View style={styles.reasons}>
                {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => (
                  <Chip key={value} label={label} active={value === reason} disabled={report.isPending} onPress={() => setReason(value)} />
                ))}
              </View>
              <ThemedInput
                accessibilityLabel={messages.DETAILS}
                placeholder={messages.DETAILS}
                placeholderTextColor={theme.textSecondary}
                multiline
                maxLength={1000}
                editable={!report.isPending}
                value={details}
                onChangeText={setDetails}
                style={[styles.input, { color: theme.text, borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}
              />
              {report.isError ? (
                <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>{messages.SEND_FAILED}</ThemedText>
              ) : null}
              <View style={styles.actions}>
                <PillButton variant="secondary" label={UI_MESSAGES.COMMON.CANCEL} disabled={report.isPending} onPress={onClose} />
                <PillButton label={messages.SEND} disabled={!reason} loading={report.isPending}
                  onPress={() => { if (reason) report.mutate(reason); }} />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </RNHostView>
      </BottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  input: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    textAlignVertical: 'top',
  },
});
