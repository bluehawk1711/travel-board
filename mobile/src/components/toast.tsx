import { Toaster } from '@/components/reacticx/Toast';

export function ToastViewport() {
  return <Toaster position="top" duration={3000} visibleToasts={2} swipeToDismiss />;
}
