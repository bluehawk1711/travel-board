import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Simple bottom tab bar: a plain full-width row pinned to the bottom of the
 * navigator flow (no floating pill, no raised FAB), with a sliding highlight
 * that springs between destinations and per-tab icon/label motion.
 * Replaces the platform-native tab bar so web, iOS and Android share chrome.
 */

/** One row slot — `null` is the center Create action. */
type TabDef = {
  name: string;
  label: string;
  icon: 'dashboard' | 'explore' | 'chat' | 'person';
};
const SLOTS: (TabDef | null)[] = [
  { name: 'index', label: 'Boards', icon: 'dashboard' },
  { name: 'explore', label: 'Explore', icon: 'explore' },
  null,
  { name: 'chat/index', label: 'Chat', icon: 'chat' },
  { name: 'profile', label: 'Profile', icon: 'person' },
];

/** Horizontal breathing room around the sliding indicator inside each slot. */
const INDICATOR_INSET = 6;
const SPRING = { damping: 18, stiffness: 170, mass: 0.7 };

type BottomTabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
    navigate: (name: string) => void;
  };
};

// Local label (10px, bold when active) so the bar stays self-contained.
function TabLabel({ focused, color, children }: { focused: boolean; color: string; children: string }) {
  return (
    <Text numberOfLines={1} style={[styles.tabLabel, { color, fontWeight: focused ? '700' : '600' }]}>
      {children}
    </Text>
  );
}

function TabItem({
  tab,
  focused,
  onPress,
}: {
  tab: TabDef;
  focused: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = focused ? theme.primary : theme.textSecondary;

  // Spring 0 → 1 on focus: icon scales up, label lifts into full opacity.
  const active = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    active.value = withSpring(focused ? 1 : 0, { damping: 15, stiffness: 190 });
  }, [focused, active]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.88 + active.value * 0.12 }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: 0.65 + active.value * 0.35,
    transform: [{ translateY: (1 - active.value) * 2 }],
  }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
    >
      <Animated.View style={iconStyle}>
        <MaterialIcons name={tab.icon} size={24} color={color} />
      </Animated.View>
      <Animated.Text
        numberOfLines={1}
        style={[
          styles.tabLabel,
          labelStyle,
          { color, fontWeight: focused ? '700' : '600' },
        ]}
      >
        {tab.label}
      </Animated.Text>
    </Pressable>
  );
}

function CreateItem({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Create board"
      onPress={onPress}
      style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
    >
      <View style={[styles.createChip, { backgroundColor: theme.primary }]}>
        <MaterialIcons name="add" size={22} color={theme.onPrimary} />
      </View>
      <TabLabel focused={false} color={theme.textSecondary}>
        Create
      </TabLabel>
    </Pressable>
  );
}

export function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const activeName = state.routes[state.index]?.name;

  const [rowWidth, setRowWidth] = useState(0);
  const indicatorX = useSharedValue(0);
  const indicatorWidth = useSharedValue(0);
  const indicatorOpacity = useSharedValue(0);

  const activeSlot = SLOTS.findIndex((slot) => slot?.name === activeName);

  // Slide the highlight to the focused tab; fade it out for hidden routes
  // (settings / following / search — reachable but not shown in the bar).
  useEffect(() => {
    if (rowWidth === 0 || activeSlot < 0) {
      indicatorOpacity.value = withTiming(0, { duration: 160 });
      return;
    }
    const slotWidth = rowWidth / SLOTS.length;
    indicatorX.value = withSpring(activeSlot * slotWidth + INDICATOR_INSET, SPRING);
    indicatorWidth.value = withSpring(
      Math.max(slotWidth - INDICATOR_INSET * 2, 0),
      SPRING,
    );
    indicatorOpacity.value = withTiming(1, { duration: 180 });
  }, [activeSlot, rowWidth, indicatorX, indicatorWidth, indicatorOpacity]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
    width: indicatorWidth.value,
    opacity: indicatorOpacity.value,
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    setRowWidth(event.nativeEvent.layout.width);
  };

  const handlePress = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!event.defaultPrevented) {
      navigation.navigate(route.name);
    }
  };

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.background,
          borderTopColor: theme.borderSubtle,
          paddingBottom: Math.max(insets.bottom, Spacing.two),
        },
      ]}
    >
      <View style={styles.row} onLayout={handleLayout}>
        <Animated.View
          style={[
            styles.indicator,
            { backgroundColor: theme.primaryContainer },
            indicatorStyle,
          ]}
        />
        {SLOTS.map((slot, index) =>
          slot ? (
            <TabItem
              key={slot.name}
              tab={slot}
              focused={activeName === slot.name}
              onPress={() => handlePress(slot.name)}
            />
          ) : (
            <CreateItem key={`slot-${index}`} onPress={() => router.push('/board/create')} />
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  indicator: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    borderRadius: Radius.full,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 52,
    paddingVertical: Spacing.half,
  },
  tabPressed: {
    opacity: 0.8,
  },
  tabLabel: {
    fontSize: 10,
    letterSpacing: -0.2,
  },
  createChip: {
    width: 32,
    height: 32,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
