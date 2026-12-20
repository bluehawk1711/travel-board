import type { ComponentProps } from 'react';
import { EmptyState } from '@/components/panelui/empty-state';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { useTheme } from '@/hooks/use-theme';

export function EmptySection({ title, description, icon, action, onAction }: {
  title: string;
  description?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  action?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <EmptyState size="sm" className="self-stretch py-5">
      <EmptyState.Media>
        <Ionicons name={icon} size={32} color={theme.accent} />
      </EmptyState.Media>
      <EmptyState.Title><ThemedText type="smallBold">{title}</ThemedText></EmptyState.Title>
      {description ? <EmptyState.Description>{description}</EmptyState.Description> : null}
      {action && onAction ? <EmptyState.Content><PillButton label={action} onPress={onAction} /></EmptyState.Content> : null}
    </EmptyState>
  );
}
