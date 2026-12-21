import { Ionicons } from '@/components/ui/brand-icons';
import { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getApiUrl } from '@/lib/api-url-store';
import {
  clearLogs,
  useLogEntries,
  type LogEntry,
} from '@/lib/logger';
import { APP, UI_MESSAGES } from '@travel-board/shared';

/**
 * On-device diagnostics viewer (Settings → Diagnostics → Logs): every failed
 * API request and uncaught app error captured by `lib/logger.ts`, newest
 * first, with export to the device's files (share sheet → Downloads) and a
 * clear action. Works identically in debug and release builds.
 */

function fmtLocal(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Plain-text rendering of the whole buffer for the exported file. */
function exportText(entries: LogEntry[]): string {
  const head = [
    `${APP.name} diagnostics`,
    `exported: ${new Date().toISOString()}`,
    `platform: ${Platform.OS} ${String(Platform.Version)}`,
    `api: ${getApiUrl()}`,
    `entries: ${entries.length}`,
    '='.repeat(48),
  ].join('\n');
  const body = [...entries]
    .reverse()
    .map(
      (entry) =>
        `[${new Date(entry.ts).toISOString()}] ${entry.level.toUpperCase()} ${entry.tag}\n${entry.message}`,
    )
    .join(`\n\n${'-'.repeat(48)}\n\n`);
  return `${head}\n\n${body}\n`;
}

function LogRow({ entry }: { entry: LogEntry }) {
  const theme = useTheme();
  const color =
    entry.level === 'error'
      ? theme.danger
      : entry.level === 'warn'
        ? theme.golden
        : theme.info;

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.rowHead}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <ThemedText type="smallBold" style={{ color }}>
          {entry.level.toUpperCase()}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {entry.tag}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
          {fmtLocal(entry.ts)}
        </ThemedText>
      </View>
      <ThemedText type="small" style={styles.message} selectable>
        {entry.message}
      </ThemedText>
    </View>
  );
}

export default function LogsScreen() {
  const theme = useTheme();
  const entries = useLogEntries();
  const [exportError, setExportError] = useState<string | null>(null);

  const exportLogs = useCallback(async () => {
    setExportError(null);
    try {
      const Sharing = await import('expo-sharing');
      const { File, Paths } = await import('expo-file-system');
      if (!(await Sharing.isAvailableAsync())) {
        setExportError(UI_MESSAGES.LOGS.EXPORT_FAILED);
        return;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = new File(Paths.cache, `travel-board-logs-${stamp}.txt`);
      file.create();
      file.write(exportText(entries));
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/plain',
        dialogTitle: UI_MESSAGES.LOGS.EXPORT,
        UTI: 'public.plain-text',
      });
    } catch {
      setExportError(UI_MESSAGES.LOGS.EXPORT_FAILED);
    }
  }, [entries]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <ScreenHeader title={UI_MESSAGES.LOGS.TITLE} divider />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ThemedText type="small" themeColor="textSecondary">
          {UI_MESSAGES.LOGS.DESCRIPTION}
        </ThemedText>

        <View style={styles.actions}>
          <PillButton
            label={UI_MESSAGES.LOGS.EXPORT}
            onPress={() => void exportLogs()}
            style={styles.flexButton}
          />
          <PillButton
            label={UI_MESSAGES.LOGS.CLEAR}
            variant="ghost"
            onPress={clearLogs}
            style={styles.flexButton}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {UI_MESSAGES.LOGS.COUNT_LABEL(entries.length)}
        </ThemedText>
        {exportError ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {exportError}
          </ThemedText>
        ) : null}

        {entries.length === 0 ? (
          <View
            style={[
              styles.empty,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={28}
              color={theme.textSecondary}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {UI_MESSAGES.LOGS.EMPTY}
            </ThemedText>
          </View>
        ) : (
          [...entries]
            .reverse()
            .map((entry, index) => (
              <LogRow
                key={`${entry.ts}-${index}`}
                entry={entry}
              />
            ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: MaxContentWidth },
  content: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.five },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flexButton: { flex: 1 },
  row: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.two,
    gap: Spacing.one,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  time: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  message: { lineHeight: 18 },
  empty: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.five,
  },
});
