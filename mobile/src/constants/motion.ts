import { Easing } from 'react-native-reanimated';

/** Shared timings and curves. Motion stays short, reversible and interruptible. */
export const Motion = {
  duration: {
    press: 110,
    tab: 160,
    indicator: 200,
    dropdown: 180,
    menuOpen: 380,
    menuClose: 260,
    heroExpand: 320,
    heroReturn: 250,
    skeleton: 1350,
    reveal: 200,
  },
  easing: {
    enter: Easing.out(Easing.cubic),
    exit: Easing.inOut(Easing.quad),
    indicator: Easing.out(Easing.cubic),
    linear: Easing.linear,
  },
  travel: {
    menuRowOffset: 10,
    dropdownOffset: 6,
    revealOffset: 4,
  },
} as const;
