import { lazy, Suspense } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { BoardOverviewScreen } from '@/components/board/board-overview-screen';
import { LoadingSection } from '@/components/ui/loading-section';

export { ErrorBoundary } from 'expo-router';
const Editor = lazy(() => import('@/components/board/board-editor-screen'));

export default function BoardRoute() {
  const { id, entry, day } = useLocalSearchParams<{ id: string; entry?: string; day?: string }>();
  if (entry === 'editor' || day !== undefined) {
    return <Suspense fallback={<LoadingSection for="board" />}><Editor /></Suspense>;
  }
  return <BoardOverviewScreen id={id} />;
}
