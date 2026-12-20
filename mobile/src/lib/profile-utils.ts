import { ONBOARDING_INTEREST_LABELS, type OnboardingInterest } from '@travel-board/shared';

/** Map stored onboarding-interest keys to display labels. */
export function interestLabels(values?: readonly string[] | null): string[] {
  const labels: string[] = [];
  for (const value of values ?? []) {
    const label = ONBOARDING_INTEREST_LABELS[value as OnboardingInterest];
    if (label) labels.push(label);
  }
  return labels;
}

/** Human-readable duration from a board's date range ("3 days"). */
export function profileBoardDuration(board: {
  startDate: string | null;
  endDate: string | null;
}): string | null {
  if (!board.startDate || !board.endDate) return null;
  const start = new Date(board.startDate).getTime();
  const end = new Date(board.endDate).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days < 1 || days > 60) return null;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
