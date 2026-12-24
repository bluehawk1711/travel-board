import { Ionicons } from '@/components/ui/brand-icons';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Motion } from '@/constants/motion';
import { Shadows, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';
import { ThemedText } from '@/components/themed-text';
import { UI_MESSAGES } from '@travel-board/shared';

/** Pressable that accepts Reanimated styles (used for the menu backdrop). */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Floating bottom navigation. The center Create control is a menu trigger:
 * one shared progress value grows the same rounded surface upward from its
 * top edge, rotates the plus into an X and reveals two actions. The tab row
 * and content underneath never move.
 */

type IconName = React.ComponentProps<typeof Ionicons>['name'];

type Destination = {
  key: string;
  label: string;
  route?: string;
  icon: { active: IconName; inactive: IconName };
};

const DESTINATIONS: Destination[] = [
  {
    key: 'home',
    label: UI_MESSAGES.NAV.HOME,
    route: 'index',
    icon: { active: 'home', inactive: 'home' },
  },
  {
    key: 'search',
    label: UI_MESSAGES.NAV.SEARCH,
    route: 'search',
    icon: { active: 'search', inactive: 'search-outline' },
  },
  {
    key: 'create',
    label: 'Create',
    icon: { active: 'add', inactive: 'add' },
  },
  {
    key: 'chats',
    label: UI_MESSAGES.NAV.CHATS,
    route: 'chat/index',
    icon: { active: 'chatbox', inactive: 'chatbox-outline' },
  },
  {
    key: 'boards',
    label: UI_MESSAGES.NAV.BOARDS,
    route: 'boards',
    icon: { active: 'grid', inactive: 'grid-outline' },
  },
];

const OPEN_DURATION = Motion.duration.menuOpen;
const CLOSE_DURATION = Motion.duration.menuClose;
const ACTION_DELAY = 170;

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

function clamp01(value: number) {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

function TabItem({
  destination,
  focused,
  menuProgress,
  onPress,
  onCreatePress,
}: {
  destination: Destination;
  focused: boolean;
  menuProgress: SharedValue<number>;
  onPress: () => void;
  onCreatePress?: () => void;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const isCreate = destination.key === 'create';
  const color = isCreate
    ? focused
      ? theme.text
      : theme.textSecondary
    : focused
      ? theme.text
      : theme.textSecondary;

  const focus = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    focus.set(
      withTiming(focused ? 1 : 0, {
        duration: Motion.duration.tab,
        easing: Motion.easing.enter,
        reduceMotion: reducedMotion ? ReduceMotion.Always : ReduceMotion.System,
      }),
    );
  }, [focused, focus, reducedMotion]);

  const quietStyle = useAnimatedStyle(() => {
    const quiet = isCreate ? 0 : menuProgress.get() * 0.5;
    return { opacity: 1 - quiet };
  });

  const activeIconStyle = useAnimatedStyle(() =>
    isCreate
      ? {
          transform: [{ rotate: `${menuProgress.get() * 45}deg` }],
          opacity: 1,
        }
      : { opacity: focus.get() },
  );
  const inactiveIconStyle = useAnimatedStyle(() => ({
    opacity: isCreate ? 0 : 1 - focus.get(),
  }));
  const activeLabelStyle = useAnimatedStyle(() => ({
    opacity: isCreate ? 1 - menuProgress.get() : focus.get(),
  }));
  const inactiveLabelStyle = useAnimatedStyle(() => ({
    opacity: isCreate ? 0 : 1 - focus.get(),
  }));
  const closeLabelStyle = useAnimatedStyle(() => ({
    opacity: menuProgress.get(),
  }));

  return (
    <Pressable
      accessibilityRole={isCreate ? 'button' : 'tab'}
      accessibilityLabel={isCreate ? (focused ? 'Close create menu' : 'Create menu') : destination.label}
      accessibilityHint={isCreate ? 'Opens board creation and experience sharing' : undefined}
      accessibilityState={
        isCreate
          ? { expanded: focused, selected: focused }
          : { selected: focused }
      }
      onPress={isCreate ? onCreatePress : onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <Animated.View style={[styles.iconWrap, quietStyle]}>
        {isCreate ? (
          <Animated.View style={activeIconStyle}>
            <Ionicons name="add" size={25} color={color} />
          </Animated.View>
        ) : (
          <>
            <Animated.View style={[styles.iconLayer, inactiveIconStyle]}>
              <Ionicons name={destination.icon.inactive} size={24} color={color} />
            </Animated.View>
            <Animated.View style={[styles.iconLayer, activeIconStyle]}>
              <Ionicons name={destination.icon.active} size={24} color={color} />
            </Animated.View>
          </>
        )}
      </Animated.View>
      <View style={styles.labelWrap}>
        {isCreate ? (
          <>
            <Animated.Text
              numberOfLines={1}
              style={[
                styles.label,
                styles.labelLayer,
                { color: theme.textSecondary, fontWeight: focused ? '700' : '600' },
                activeLabelStyle,
              ]}
            >
              Create
            </Animated.Text>
            <Animated.Text
              numberOfLines={1}
              style={[
                styles.label,
                styles.labelLayer,
                { color: theme.text, fontWeight: '700' },
                closeLabelStyle,
              ]}
            >
              Close
            </Animated.Text>
          </>
        ) : (
          <>
            <Animated.Text
              numberOfLines={1}
              style={[
                styles.label,
                styles.labelLayer,
                { color: theme.textSecondary, fontWeight: '600' },
                inactiveLabelStyle,
              ]}
            >
              {destination.label}
            </Animated.Text>
            <Animated.Text
              numberOfLines={1}
              style={[
                styles.label,
                styles.labelLayer,
                { color: theme.text, fontWeight: '700' },
                activeLabelStyle,
              ]}
            >
              {destination.label}
            </Animated.Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

function MenuRow({
  title,
  art,
  onPress,
  style,
  disabled,
}: {
  title: string;
  art: number;
  onPress: () => void;
  style: object;
  disabled: boolean;
}) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  return (
    <Animated.View
      style={[
        styles.menuRow,
        {
          backgroundColor: dark ? theme.backgroundElement : '#F9F9F9',
          borderColor: dark ? theme.borderSubtle : '#ECECEC',
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.menuRowPress, pressed && { opacity: 0.7 }]}
      >
        <Image source={art} style={styles.menuArt} contentFit="cover" />
        <ThemedText type="smallBold" style={styles.menuLabel} numberOfLines={1}>
          {title}
        </ThemedText>
        <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
      </Pressable>
    </Animated.View>
  );
}

export function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const activeName = state.routes[state.index]?.name;
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuHeight, setMenuHeight] = useState(150);
  const progress = useSharedValue(0);
  const navigating = useRef(false);
  const actionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setMenu = (open: boolean) => {
    setMenuOpen(open);
    progress.set(
      withTiming(open ? 1 : 0, {
        duration: open ? OPEN_DURATION : CLOSE_DURATION,
        easing: open ? Motion.easing.enter : Motion.easing.exit,
        reduceMotion: reducedMotion ? ReduceMotion.Always : ReduceMotion.System,
      }),
    );
  };

  const closeMenu = () => {
    if (menuOpen) setMenu(false);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMenu(false);
      return true;
    });
    return () => sub.remove();
  }, [menuOpen]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !menuOpen) return;
    const target = globalThis as unknown as {
      addEventListener?: (type: string, listener: (event: { key?: string }) => void) => void;
      removeEventListener?: (type: string, listener: (event: { key?: string }) => void) => void;
    };
    const listener = (event: { key?: string }) => {
      if (event.key === 'Escape') setMenu(false);
    };
    target.addEventListener?.('keydown', listener);
    return () => target.removeEventListener?.('keydown', listener);
  }, [menuOpen]);

  useEffect(
    () => () => {
      if (actionTimer.current) clearTimeout(actionTimer.current);
    },
    [],
  );

  const runAction = (route: '/board/create' | '/experience/new') => {
    if (navigating.current) return;
    navigating.current = true;
    hapticFeedback('selection');
    setMenu(false);
    actionTimer.current = setTimeout(() => {
      navigating.current = false;
      router.push(route as Href);
    }, ACTION_DELAY);
  };

  const handlePress = (destination: Destination) => {
    if (!destination.route) return;
    if (menuOpen) {
      setMenu(false);
    }
    const route = state.routes.find((r) => r.name === destination.route);
    if (!route) return;
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!event.defaultPrevented) {
      if (activeName !== route.name) hapticFeedback('selection');
      navigation.navigate(route.name);
    }
  };

  const clipStyle = useAnimatedStyle(() => ({
    height: progress.get() * menuHeight,
    opacity: progress.get() > 0 ? 1 : 0,
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const rowOneStyle = useAnimatedStyle(() => {
    const local = clamp01((progress.get() - 0.2) / 0.62);
    return {
      opacity: local,
      transform: [{ translateY: (1 - local) * 10 }],
    };
  });
  const rowTwoStyle = useAnimatedStyle(() => {
    const local = clamp01((progress.get() - 0.34) / 0.62);
    return {
      opacity: local,
      transform: [{ translateY: (1 - local) * 12 }],
    };
  });

  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: Math.max(insets.bottom, Spacing.two) + Spacing.two },
      ]}
      pointerEvents="box-none"
    >
      {/* Dimmed scrim so the create menu reads as a layer above the screen. */}
      <AnimatedPressable
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onPress={closeMenu}
        pointerEvents={menuOpen ? 'auto' : 'none'}
        style={[styles.backdrop, backdropStyle, { height }]}
      />
      <View style={[styles.barShadow, Shadows.nav]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.background,
            borderColor: theme.borderSubtle,
          },
        ]}
      >
        <Animated.View
          style={[styles.menuClip, clipStyle]}
          pointerEvents={menuOpen ? 'auto' : 'none'}
          accessibilityElementsHidden={!menuOpen}
          importantForAccessibility={menuOpen ? 'auto' : 'no-hide-descendants'}
        >
          <Animated.View
            style={styles.menuContent}
            onLayout={(event) => {
              const next = Math.ceil(event.nativeEvent.layout.height);
              if (next > 0 && Math.abs(next - menuHeight) > 1) setMenuHeight(next);
            }}
          >
            <MenuRow
              title="Create Scoutboard"
              art={require('@/assets/Scoutboard Travel Planning Board.png')}
              onPress={() => runAction('/board/create')}
              style={rowOneStyle}
              disabled={!menuOpen}
            />
            <MenuRow
              title="Share your experience"
              art={require('@/assets/Polaroid Travel Photos with Plus Button.png')}
              onPress={() => runAction('/experience/new')}
              style={rowTwoStyle}
              disabled={!menuOpen}
            />
          </Animated.View>
        </Animated.View>
        <View style={styles.tabRow}>
          {DESTINATIONS.map((destination) => (
            <TabItem
              key={destination.key}
              destination={destination}
              focused={
                destination.key === 'create'
                  ? menuOpen
                  : destination.route != null && activeName === destination.route
              }
              menuProgress={progress}
              onPress={() => handlePress(destination)}
              onCreatePress={
                destination.key === 'create'
                  ? () => {
                      hapticFeedback('light');
                      setMenu(!menuOpen);
                    }
                  : undefined
              }
            />
          ))}
        </View>
      </View>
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
  backdrop: {
    position: 'absolute',
    left: -Spacing.four,
    right: -Spacing.four,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  barShadow: {
    width: '100%',
    maxWidth: 560,
    borderRadius: 34,
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  bar: {
    width: '100%',
    borderRadius: 34,
    borderWidth: 1,
    overflow: 'hidden',
    zIndex: 1,
  },
  menuClip: {
    overflow: 'hidden',
  },
  menuContent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    // Wide enough that the row shadows are not clipped by menuClip.
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    // Room for the row shadows so menuClip does not cut them off.
    paddingBottom: Spacing.five,
    gap: Spacing.two,
  },
  menuRow: {
    borderRadius: 28,
    borderWidth: 1,
    minHeight: 58,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 7,
  },
  menuRowPress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 58,
  },
  menuArt: {
    width: 40,
    height: 40,
    borderRadius: 14,
  },
  menuLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.half,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: Spacing.one,
    minHeight: 54,
  },
  pressed: { opacity: 0.65 },
  iconWrap: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelWrap: {
    width: '100%',
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    letterSpacing: -0.1,
    textAlign: 'center',
  },
  labelLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
});
