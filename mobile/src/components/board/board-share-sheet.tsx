import { AppSheet } from '@/components/ui/app-sheet';
import * as Clipboard from 'expo-clipboard';
import { Share, StyleSheet, View } from 'react-native';
import QRCodeStyled from 'react-native-qrcode-styled';

import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useToastStore } from '@/lib/toast-store';

export function BoardShareSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const showToast = useToastStore((state) => state.showToast);
  const webOrigin = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://travel-board.app';
  const url = `${webOrigin.replace(/\/$/, '')}/boards/${id}`;
  const nativeLink = `travelboard://board/${id}`;
  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(url);
      onClose();
      showToast('Board link copied', 'success');
    } catch {
      showToast('Couldn’t copy the board link.', 'error');
    }
  };

  return (
    <AppSheet title="Share board" onClose={onClose}>
      <View style={styles.content}>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {title}
        </ThemedText>
        <View style={styles.qrBox}>
          <QRCodeStyled
            data={nativeLink}
            size={168}
            padding={10}
            style={{ backgroundColor: '#FFFFFF', borderRadius: Radius.lg }}
          />
        </View>
        <View style={styles.buttonRow}>
          <PillButton label="Copy link" compact onPress={() => void copyLink()} style={styles.button} />
          <PillButton
            label="Share link"
            compact
            variant="secondary"
            onPress={() => void Share.share({ title, message: `${title}\n${url}`, url }).catch(() => undefined)}
            style={styles.button}
          />
        </View>
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: Spacing.three },
  qrBox: { padding: Spacing.two, borderRadius: Radius.lg, backgroundColor: '#FFFFFF' },
  buttonRow: { flexDirection: 'row', gap: Spacing.two, alignSelf: 'stretch' },
  button: { flex: 1 },
});
