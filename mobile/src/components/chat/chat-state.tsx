import { EmptySection } from '@/components/ui/empty-section';

export function ChatState({ title, description, action, onAction, error = false }: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  error?: boolean;
}) {
  return <EmptySection title={title} description={description} action={action} onAction={onAction}
    icon={error ? 'cloud-offline-outline' : 'chatbubbles-outline'} />;
}
