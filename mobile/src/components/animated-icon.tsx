import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { APP } from '@travel-board/shared';

const DURATION = 600;

/**
 * Native splash hand-off: shows the brand logo on the warm parchment canvas
 * (matching the expo-splash-screen plugin config in app.json) while the JS
 * runtime boots, then dissolves into the app.
 */
export function AnimatedSplashOverlay({ ready }: { ready: boolean }) {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [laidOut, setLaidOut] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!ready || !laidOut) return;
    void SplashScreen.hideAsync().finally(() => setAnimate(true));
  }, [ready, laidOut]);

  if (!visible) return null;

  const splashKeyframe = new Keyframe({
    0: {
      transform: [{ scale: 1 }],
      opacity: 1,
    },
    20: {
      opacity: 1,
    },
    70: {
      opacity: 0,
      easing: Easing.elastic(0.7),
    },
    100: {
      opacity: 0,
      transform: [{ scale: 1 }],
      easing: Easing.elastic(0.7),
    },
  });

  const image = (
    <Image
      style={styles.wordmark}
      contentFit="contain"
      accessibilityLabel={APP.name}
      source={
        scheme === 'dark'
          ? require('@/assets/brand/logo-horizontal-light.png')
          : require('@/assets/brand/logo-horizontal-dark.png')
      }
    />
  );
  const background = { backgroundColor: theme.background };

  return animate ? (
    <Animated.View
      entering={splashKeyframe.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={[styles.splashOverlay, background]}>
      {image}
    </Animated.View>
  ) : (
    <View
      onLayout={() => setLaidOut(true)}
      style={[styles.splashOverlay, background]}>
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  wordmark: { width: 210, height: 54 },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
