import { createContext, memo, useContext, useEffect } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';

const Progress = createContext<SharedValue<number> | null>(null);

export function SkeletonGroup({ children, ...props }: ViewProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(0);
    if (!reduced) progress.set(withRepeat(withTiming(1, { duration: 1350, easing: Easing.linear }), -1));
    return () => cancelAnimation(progress);
  }, [progress, reduced]);
  return <Progress.Provider value={progress}><View {...props}>{children}</View></Progress.Provider>;
}

export interface SkeletonProps {
  className?: string;
  style?: ViewProps['style'];
  label?: string;
}

export const Skeleton = memo(function Skeleton({ className, style, label }: SkeletonProps) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const progress = useContext(Progress);
  const reduced = useReducedMotion();
  const width = useSharedValue(0);
  const shimmer = useAnimatedStyle(() => ({
    transform: [{ translateX: width.get() * ((progress?.get() ?? 0) * 1.65 - 0.65) }],
  }));
  return (
    <View
      className={className}
      accessibilityRole={label ? 'progressbar' : undefined}
      accessibilityLabel={label}
      accessibilityState={{ busy: Boolean(label) }}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'auto' : 'no-hide-descendants'}
      onLayout={({ nativeEvent }) => width.set(nativeEvent.layout.width)}
      style={[styles.base, { backgroundColor: theme.backgroundSelected }, style]}
    >
      {progress && !reduced ? <Animated.View pointerEvents="none" style={[styles.band, shimmer]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="shimmer" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0" stopColor="#fff" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#fff" stopOpacity={dark ? 0.13 : 0.68} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#shimmer)" />
        </Svg>
      </Animated.View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  base: { overflow: 'hidden', borderRadius: 8 },
  band: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '65%' },
});
