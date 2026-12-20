import { useReducedMotion as useSystemReducedMotion } from 'react-native-reanimated';

import { useMotionPreferenceStore } from '@/lib/motion-preference';

/** True when the OS asks for less motion or the user enabled Reduce motion. */
export function useReducedMotion(): boolean {
  const system = useSystemReducedMotion();
  const preference = useMotionPreferenceStore((state) => state.reduceMotion);
  return system || preference;
}
