import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@/components/ui/brand-icons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function PlacePhotoCard({ title, image, onPress, detail, tall = false }: {
  title: string; image: string | null; onPress: () => void; detail?: string; tall?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.card, tall ? styles.tall : styles.wide, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <View pointerEvents="none" style={styles.placeholder}>
        <Ionicons name="location-outline" size={28} color={theme.textSecondary} />
      </View>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} recyclingKey={image} /> : null}
      <View style={tall ? styles.top : styles.bottom}>
        <ThemedText type={tall ? 'smallBold' : 'default'} numberOfLines={2} style={styles.label}>{title}</ThemedText>
        {detail ? <ThemedText type="small" style={styles.label}>{detail}</ThemedText> : null}
      </View>
      {!tall ? <View style={styles.arrow}><Ionicons name="arrow-up-outline" size={19} color={theme.onImage} /></View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: Radius.lg },
  wide: { width: '100%', aspectRatio: 1.42, justifyContent: 'flex-end' },
  tall: { width: 118, height: 176, justifyContent: 'flex-start' },
  top: { padding: Spacing.two, backgroundColor: '#11111166' },
  bottom: { padding: Spacing.three, paddingRight: 56, backgroundColor: '#111111aa', gap: 2 },
  label: { color: '#fff' },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  arrow: { position: 'absolute', bottom: 10, right: 10, width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#151518D9', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF62' },
  pressed: { opacity: 0.87 },
});
