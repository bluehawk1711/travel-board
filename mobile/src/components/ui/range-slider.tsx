import { useMemo, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

const THUMB = 18;
const INSET = THUMB / 2;

/**
 * Reusable single-value slider. Works inside sheets and modals without native
 * modules. The track is inset by half a thumb so both ends align with the
 * thumb center.
 */
export function RangeSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled = false,
  fillColor,
  trackColor,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  fillColor?: string;
  trackColor?: string;
  label?: string;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const responder = useMemo(() => {
    const usable = Math.max(0, width - INSET * 2);
    const update = (x: number) => {
      if (!usable || max <= min) return;
      const ratio = Math.min(1, Math.max(0, (x - INSET) / usable));
      const raw = min + ratio * (max - min);
      const snapped = Math.min(max, Math.max(min, Math.round((raw - min) / step) * step + min));
      onChange(Math.round(snapped));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (event) => update(event.nativeEvent.locationX),
      onPanResponderMove: (event) => update(event.nativeEvent.locationX),
    });
  }, [width, disabled, min, max, step, onChange]);

  const usable = Math.max(0, width - INSET * 2);
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const offset = usable * ratio;
  const fill = fillColor ?? theme.text;
  const track = trackColor ?? theme.backgroundElement;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      style={styles.wrap}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={[styles.track, { left: INSET, right: INSET, backgroundColor: track }]}>
        <View style={[styles.fill, { width: offset, backgroundColor: fill }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: offset, backgroundColor: fill, opacity: disabled ? 0.4 : 1 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 30, justifyContent: 'center' },
  track: { position: 'absolute', top: 12, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%' },
  thumb: {
    position: 'absolute',
    top: 6,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
  },
});
