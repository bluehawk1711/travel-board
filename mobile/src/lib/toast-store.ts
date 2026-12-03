import { create } from 'zustand';
import { toast } from '@/components/reacticx/Toast';

export type ToastType = 'error' | 'success' | 'info';

interface ToastState {
  showToast: (message: string, type?: ToastType) => void;
  hideToast: () => void;
}

export const useToastStore = create<ToastState>(() => ({
  showToast: (message, type = 'info') => {
    toast[type](message);
  },
  hideToast: toast.dismissAll,
}));
