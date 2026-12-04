import { AppSheet } from '@/components/ui/app-sheet';
import * as Clipboard from 'expo-clipboard';
import { Share, StyleSheet, View } from 'react-native';

import { QRCode } from '@/components/reacticx/qr-code';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { Spacing } from '@/constants/theme';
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
    <AppSheet expanded title="Share board" onClose={onClose}>
      <View style={styles.content}>
        <ThemedText numberOfLines={2}>{title}</ThemedText>
        <QRCode defaultExpanded backgroundColorFocused="#fff">
          <QRCode.Label>Show board QR</QRCode.Label>
          <QRCode.Value value={nativeLink} size={185} />
        </QRCode>
        <ThemedText type="small" themeColor="textSecondary">Scan with Outscout installed to open this board in the app.</ThemedText>
        <PillButton label="Copy link" onPress={() => void copyLink()} />
        <PillButton label="Share link" variant="secondary" onPress={() => void Share.share({ title, message: `${title}\n${url}`, url }).catch(() => undefined)} />
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: Spacing.three },
});
