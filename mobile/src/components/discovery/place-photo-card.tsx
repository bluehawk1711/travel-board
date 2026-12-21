import { Image } from 'expo-image';
import { usePathname } from 'expo-router';
import { useId, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@/components/ui/brand-icons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useHeroStore } from '@/lib/hero-transition';

export function PlacePhotoCard({ title, image, onPress, detail, tall = false, featured = false, compact = false, location, onSave, heroEntityId, credit }: {
  title: string; image: string | null; onPress: () => void; detail?: string; tall?: boolean;
  featured?: boolean; compact?: boolean; location?: string; onSave?: () => void;
  /** When set, the card thumbnail expands into that entity's detail hero. */
  heroEntityId?: string;
  /** Source credit shown under the card copy, e.g. "Google Maps · Wikipedia · Taj Mahal". */
  credit?: string;
}) {
  const theme = useTheme();
  const pathname = usePathname();
  const cardRef = useRef<View>(null);
  const begin = useHeroStore((state) => state.begin);
  const handlePress = () => {
    if (!image || !heroEntityId || !cardRef.current) {
      onPress();
      return;
    }
    let navigated = false;
    const go = () => {
      if (navigated) return;
      navigated = true;
      onPress();
    };
    cardRef.current.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        begin({
          entityId: `place:${heroEntityId}`,
          uri: image,
          from: { x, y, width, height, borderRadius: 22 },
          sourceRoute: pathname,
        });
      }
      go();
    });
    setTimeout(go, 80);
  };
  return (
    <Pressable ref={cardRef} accessibilityRole="link" accessibilityLabel={title} onPress={handlePress} style={({ pressed }) => [styles.card, featured ? styles.featured : tall ? styles.tall : styles.wide, compact && styles.compact, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <View pointerEvents="none" style={styles.placeholder}>
        <Ionicons name="location-outline" size={28} color={theme.textSecondary} />
      </View>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} recyclingKey={image} /> : null}
      <PhotoShade top={tall} />
      {featured ? (
        <>
          <View style={[styles.featureTop, compact && styles.compactTop]}>
            {!compact ? <View style={styles.locationBadge}>
              <Ionicons name="location" size={15} color="#fff" />
              <ThemedText type="smallBold" numberOfLines={1} style={[styles.label, styles.locationText]}>{location ?? detail ?? title}</ThemedText>
            </View> : null}
            {onSave ? <Pressable accessibilityRole="button" accessibilityLabel={`Save ${title} to a board`} hitSlop={6} onPress={(event) => { event.stopPropagation(); onSave(); }} style={styles.bookmark}>
              <Ionicons name="bookmark-outline" size={19} color="#fff" />
            </Pressable> : null}
          </View>
          <View pointerEvents="none" style={styles.featureFooter}>
            <View style={[styles.featureCopy, compact && styles.compactCopy]}>
              <ThemedText type={compact ? 'smallBold' : 'subtitle'} numberOfLines={2} style={styles.label}>{title}</ThemedText>
              {detail || (compact && location) ? <ThemedText type="small" numberOfLines={1} style={styles.label}>{compact ? location ?? detail : detail}</ThemedText> : null}
              {credit ? <ThemedText type="small" numberOfLines={1} style={[styles.label, styles.credit]}>{credit}</ThemedText> : null}
            </View>
            {!compact ? <View style={styles.arrow}><Ionicons name="arrow-up-outline" size={20} color={theme.onImage} /></View> : null}
          </View>
        </>
      ) : (
        <>
          <View style={tall ? styles.top : styles.bottom}>
            <ThemedText type={tall ? 'smallBold' : 'default'} numberOfLines={2} style={styles.label}>{title}</ThemedText>
            {detail ? <ThemedText type="small" style={styles.label}>{detail}</ThemedText> : null}
            {credit ? <ThemedText type="small" numberOfLines={1} style={[styles.label, styles.credit]}>{credit}</ThemedText> : null}
          </View>
          {!tall ? <View style={styles.arrow}><Ionicons name="arrow-up-outline" size={19} color={theme.onImage} /></View> : null}
        </>
      )}
    </Pressable>
  );
}

export function PhotoShade({ top }: { top: boolean }) {
  const gradientId = useId().replace(/:/g, '');
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1={top ? '100%' : '0'} x2="0" y2={top ? '0' : '100%'}>
          <Stop offset="0" stopColor="#000" stopOpacity={0} />
          <Stop offset="0.35" stopColor="#000" stopOpacity={0} />
          <Stop offset="0.65" stopColor="#000" stopOpacity={0.18} />
          <Stop offset="1" stopColor="#000" stopOpacity={0.78} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
    </Svg>
  </View>;
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: Radius.lg },
  wide: { width: '100%', aspectRatio: 1.42, justifyContent: 'flex-end' },
  featured: { width: '100%', aspectRatio: 1.04, justifyContent: 'space-between', borderRadius: 22 },
  tall: { width: 118, height: 176, justifyContent: 'flex-start' },
  compact: { aspectRatio: 0.8, borderRadius: 18 },
  compactTop: { justifyContent: 'flex-end', padding: 8 },
  compactCopy: { marginRight: 0 },
  top: { padding: Spacing.two },
  bottom: { padding: Spacing.three, paddingRight: 56, gap: 2 },
  label: { color: '#fff' },
  credit: { opacity: 0.72 },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  arrow: { position: 'absolute', bottom: 10, right: 10, width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#151518D9', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF62' },
  featureTop: { zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
  locationBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '78%', paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#141416A8', borderRadius: Radius.full },
  locationText: { flexShrink: 1 },
  bookmark: { width: 42, height: 42, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: '#141416A8', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF62' },
  featureFooter: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', padding: 12 },
  featureCopy: { flex: 1, gap: 2, marginRight: 48 },
  pressed: { opacity: 0.87 },
});
