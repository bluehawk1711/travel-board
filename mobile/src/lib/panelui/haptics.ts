import { hapticFeedback } from '@/lib/haptics';

export function selectionTick() {
  hapticFeedback('selection');
}

export function impactKnock() {
  hapticFeedback('medium');
}
