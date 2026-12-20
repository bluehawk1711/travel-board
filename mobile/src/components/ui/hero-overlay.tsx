import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useHeroStore } from '@/lib/hero-transition';

const EXPAND_MS = 320;
const RETURN_MS = 250;

function mix(from: number, to: number, progress: number) {
  'worklet';
  return from + (to - from) * progress;
}

/**
 * One measured overlay image expands a pressed card thumbnail into the
 * destination hero. The source card keeps its layout; this overlay is the only
 * image in motion and disappears on completion or cancellation.
 */
export function HeroOverlay() {
  const active = useHeroStore((state) => state.active);
  const complete = useHeroStore((state) => state.complete);
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!active) return;
    if (timer.current) clearTimeout(timer.current);
    if (reduced) {
      timer.current = setTimeout(() => complete(active.key), 20);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }
    if (active.phase === 'returning') {
      progress.set(
        withTiming(0, {
          duration: RETURN_MS,
          easing: Easing.inOut(Easing.quad),
          reduceMotion: ReduceMotion.System,
        }),
      );
      timer.current = setTimeout(() => complete(active.key), RETURN_MS + 20);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }
    if (!active.to) {
      progress.set(0);
      timer.current = setTimeout(() => complete(active.key), 750);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }
    progress.set(0);
    progress.set(
      withTiming(1, {
        duration: EXPAND_MS,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      }),
    );
    timer.current = setTimeout(() => complete(active.key), EXPAND_MS + 30);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [active?.key, active?.to, active?.phase, complete, progress, reduced]);

  const style = useAnimatedStyle(() => {
    if (!active) return { opacity: 0 };
    const to = active.to ?? active.from;
    const p = progress.get();
    return {
      position: 'absolute',
      left: mix(active.from.x, to.x, p),
      top: mix(active.from.y, to.y, p),
      width: mix(active.from.width, to.width, p),
      height: mix(active.from.height, to.height, p),
      borderRadius: mix(active.from.borderRadius, to.borderRadius, p),
      opacity: active.phase === 'returning' && p < 0.03 ? 0 : 1,
    };
  });

  if (!active) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.overlay, style]}>
      <Image source={{ uri: active.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    zIndex: 2000,
    elevation: 30,
    overflow: 'hidden',
    backgroundColor: '#111111',
  },
});
