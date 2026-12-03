import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Bottom navigation — a floating rounded bar (home / search / create / chats /
 * boards) that hovers above the content with a hairline border and a soft
 * shadow. The active destination switches to its filled glyph and a bolder
 * label; the icon and label settle with a short spring on every switch.
 */

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

type Destination = {
  key: string;
  label: string;
  /** Route name — omitted for the center Create action. */
  route?: string;
  icon: { active: IconName; inactive: IconName };
};

const DESTINATIONS: Destination[] = [
  {
    key: 'home',
    label: UI_MESSAGES.NAV.HOME,
    route: 'index',
    icon: { active: 'home', inactive: 'home-outline' },
  },
  {
    key: 'search',
    label: UI_MESSAGES.NAV.SEARCH,
    route: 'explore',
    icon: { active: 'magnify', inactive: 'magnify' },
  },
  {
    key: 'create',
    label: UI_MESSAGES.NAV.CREATE,
    icon: { active: 'plus', inactive: 'plus' },
  },
  {
    key: 'chats',
    label: UI_MESSAGES.NAV.CHATS,
    route: 'chat/index',
    icon: { active: 'chat', inactive: 'chat-outline' },
  },
  {
    key: 'boards',
    label: UI_MESSAGES.NAV.BOARDS,
    route: 'boards',
    icon: { active: 'view-headline', inactive: 'view-headline' },
  },
];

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

function TabItem({
  destination,
  focused,
  onPress,
}: {
  destination: Destination;
  focused: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = focused ? theme.text : theme.textSecondary;

  // Spring 0 → 1 on focus: the icon lifts slightly, the label fades up.
  const progress = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(focused ? 1 : 0, {
      duration: 140,
      easing: Easing.out(Easing.quad),
    });
  }, [focused, progress]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: 0.72 + progress.value * 0.28,
    transform: [{ translateY: (1 - progress.value) * 1.5 }],
  }));

  return (
    <Pressable
      accessibilityRole={destination.route ? 'tab' : 'button'}
      accessibilityLabel={destination.label}
      accessibilityState={destination.route ? { selected: focused } : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <Animated.View style={iconStyle}>
        <MaterialCommunityIcons
          name={focused ? destination.icon.active : destination.icon.inactive}
          size={24}
          color={color}
        />
      </Animated.View>
      <Animated.Text
        numberOfLines={1}
        style={[
          styles.label,
          labelStyle,
          { color, fontWeight: focused ? '700' : '600' },
        ]}
      >
        {destination.label}
      </Animated.Text>
    </Pressable>
  );
}

export function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const activeName = state.routes[state.index]?.name;

  const handlePress = (destination: Destination) => {
    // Create is an action, not a route.
    if (!destination.route) {
      router.push('/board/create');
      return;
    }
    const route = state.routes.find((r) => r.name === destination.route);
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
        styles.wrap,
        { paddingBottom: Math.max(insets.bottom, Spacing.two) + Spacing.two },
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.background,
            borderColor: theme.borderSubtle,
          },
          Shadows.nav,
        ]}
      >
        {DESTINATIONS.map((destination) => (
          <TabItem
            key={destination.key}
            destination={destination}
            focused={destination.route ? activeName === destination.route : false}
            onPress={() => handlePress(destination)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 560,
    borderRadius: 34,
    borderWidth: 1,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.half,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: Spacing.one,
  },
  pressed: { opacity: 0.6 },
  label: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
});
