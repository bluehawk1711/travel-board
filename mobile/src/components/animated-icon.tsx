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
 * Native splash hand-off: shows the icon-only brand mark on the themed canvas
 * (matching the assets and size in the splash plugin config) while the JS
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
      style={styles.icon}
      contentFit="contain"
      accessibilityLabel={APP.name}
      source={
        scheme === 'dark'
          ? require('@/assets/brand/logo-outscout-white.png')
          : require('@/assets/brand/logo-outscout.png')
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
  icon: { width: 110, height: 110 },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
