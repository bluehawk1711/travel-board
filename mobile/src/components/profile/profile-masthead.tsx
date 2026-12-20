import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { PageHeader } from '@/components/panelui/page-header';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { IconButton } from '@/components/ui/icon-button';
import { useTheme } from '@/hooks/use-theme';

const FALLBACK_BANNER = require('@/assets/images/board-cover.webp');

export function ProfileMasthead({
  name, avatar, cover, bio, actions, onCover, onAvatar, uploading,
}: {
  name: string;
  avatar?: string | null;
  cover?: string | null;
  bio?: string | null;
  actions?: ReactNode;
  onCover?: () => void;
  onAvatar?: () => void;
  uploading?: boolean;
}) {
  const theme = useTheme();
  const portrait = <Avatar name={name} uri={avatar} size={80} />;
  return (
    <PageHeader variant="page" align="start" style={styles.masthead}>
      <PageHeader.Cover
        source={cover ? { uri: cover } : FALLBACK_BANNER}
        colors={[theme.primaryContainer, theme.backgroundElement]}
        height={158}
        style={styles.cover}
      >
        {onCover ? (
          <View style={styles.coverAction}>
            <IconButton icon="image-outline" label="Change profile banner" onPress={onCover} loading={uploading} backgroundColor={theme.surfaceCard} color={theme.text} />
          </View>
        ) : null}
      </PageHeader.Cover>
      <PageHeader.Avatar size="xl">
          {onAvatar ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" disabled={uploading} onPress={onAvatar}>
              {portrait}
              <View style={[styles.camera, { backgroundColor: theme.primary, borderColor: theme.background }]}>
                <Ionicons name="camera-outline" size={14} color={theme.onPrimary} />
              </View>
            </Pressable>
          ) : portrait}
      </PageHeader.Avatar>
      <PageHeader.Content style={styles.copy}>
        <PageHeader.Title accessibilityRole="header" style={styles.name}>{name}</PageHeader.Title>
        {bio ? <ThemedText themeColor="textSecondary" style={styles.bio}>{bio}</ThemedText> : null}
      </PageHeader.Content>
      {actions ? <PageHeader.Actions style={styles.actions}>{actions}</PageHeader.Actions> : null}
    </PageHeader>
  );
}

const styles = StyleSheet.create({
  masthead: { gap: 8 },
  cover: { borderRadius: 20, overflow: 'hidden' },
  coverAction: { position: 'absolute', right: 12, top: 12 },
  copy: { paddingHorizontal: 0 },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 27, height: 27, borderWidth: 2, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 29, lineHeight: 38, fontWeight: '800', letterSpacing: -0.65 },
  bio: { lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 4 },
});
