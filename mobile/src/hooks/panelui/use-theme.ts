import { useResolvedScheme } from '@/hooks/use-theme';

/** Native PanelUI surfaces follow the app's appearance setting. */
export function useThemeMode() {
  return { mode: useResolvedScheme() };
}
