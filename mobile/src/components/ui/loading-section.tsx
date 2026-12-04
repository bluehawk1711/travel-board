import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { Ionicons } from '@/components/ui/brand-icons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const states = {
  places: { icon: 'location-outline', title: 'Finding places', detail: 'Looking up places and photos for this view.' },
  destinations: { icon: 'map-outline', title: 'Finding destinations', detail: 'Loading the destination guide.' },
  place: { icon: 'location-outline', title: 'Opening this place', detail: 'Loading details and photo credits.' },
  board: { icon: 'calendar-outline', title: 'Opening your itinerary', detail: 'Loading trip days and saved stops.' },
  boards: { icon: 'calendar-outline', title: 'Loading boards', detail: 'Getting your trips and shared plans.' },
  members: { icon: 'people-outline', title: 'Loading collaborators', detail: 'Getting board members and their access.' },
  following: { icon: 'people-outline', title: 'Loading your feed', detail: 'Looking up boards from travelers you follow.' },
  map: { icon: 'map-outline', title: 'Preparing the map', detail: 'Getting the stops and their locations.' },
  drive: { icon: 'car-outline', title: 'Calculating the drive', detail: 'Finding road connections between stops.' },
  profile: { icon: 'person-outline', title: 'Opening profile', detail: 'Loading this traveler’s profile.' },
  chat: { icon: 'chatbubbles-outline', title: 'Opening conversation', detail: 'Loading messages and participants.' },
  chats: { icon: 'chatbubbles-outline', title: 'Loading conversations', detail: 'Getting your direct, group and board chats.' },
  notifications: { icon: 'notifications-outline', title: 'Loading notifications', detail: 'Checking for activity on your trips.' },
  weather: { icon: 'cloud-outline', title: 'Checking the forecast', detail: 'Looking up weather for the selected date.' },
  reviews: { icon: 'star-outline', title: 'Loading traveler reviews', detail: 'Looking up ratings and recent reviews.' },
  session: { icon: 'compass-outline', title: 'Opening Outscout', detail: 'Restoring your session.' },
} as const satisfies Record<string, { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string }>;

export function LoadingSection({ for: target, style }: {
  for: keyof typeof states; style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const item = states[target];

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(180)}
      accessibilityRole="progressbar"
      accessibilityLabel={item.title}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }, style]}
    >
      <View style={[styles.icon, { backgroundColor: theme.primaryContainer }]}>
        <Ionicons name={item.icon} color={theme.primaryDark} size={24} />
      </View>
      <View style={styles.content}>
        <ThemedText type="smallBold">{item.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{item.detail}</ThemedText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1 },
  icon: { width: 46, height: 46, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, gap: Spacing.half },
});
