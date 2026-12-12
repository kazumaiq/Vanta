import { create } from "zustand";

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone?: "default" | "success" | "danger";
}

interface UiState {
  toasts: Toast[];
  pairModalOpen: boolean;
  pushToast: (toast: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  setPairModalOpen: (open: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  toasts: [],
  pairModalOpen: false,
  pushToast: (toast) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setPairModalOpen: (open) => set({ pairModalOpen: open }),
}));
