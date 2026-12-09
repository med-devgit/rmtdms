import React, { createContext, useContext, useState, useCallback } from 'react';
import { ToastItem } from '../types';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ToastContextType {
  toasts: ToastItem[];
  showToast: (toast: Omit<ToastItem, 'id'>) => string;
  success: (title: string, message?: string) => string;
  error: (title: string, message?: string) => string;
  warning: (title: string, message?: string) => string;
  info: (title: string, message?: string) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type, title, message, duration = 4000, action }: Omit<ToastItem, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newToast: ToastItem = { id, type, title, message, duration, action };

      setToasts((prev) => [...prev, newToast]);

      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }

      return id;
    },
    [dismissToast]
  );

  const success = useCallback(
    (title: string, message?: string) => showToast({ type: 'success', title, message }),
    [showToast]
  );

  const error = useCallback(
    (title: string, message?: string) => showToast({ type: 'error', title, message, duration: 6000 }),
    [showToast]
  );

  const warning = useCallback(
    (title: string, message?: string) => showToast({ type: 'warning', title, message, duration: 5000 }),
    [showToast]
  );

  const info = useCallback(
    (title: string, message?: string) => showToast({ type: 'info', title, message }),
    [showToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, showToast, success, error, warning, info, dismissToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-md w-full px-4">
        <AnimatePresence>
          {toasts.map((toast) => {
            const icons = {
              success: <CheckCircle2 className="w-4 h-4 text-[#0F6E66] shrink-0 mt-0.5" />,
              error: <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />,
              warning: <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />,
              info: <Info className="w-4 h-4 text-[#161614] shrink-0 mt-0.5" />,
            };

            const borderColors = {
              success: 'border-[#C9E2DC] bg-white shadow-[0_8px_24px_-12px_rgba(22,22,20,0.16)]',
              error: 'border-[#F3CACA] bg-white shadow-[0_8px_24px_-12px_rgba(22,22,20,0.16)]',
              warning: 'border-[#F0D9B5] bg-white shadow-[0_8px_24px_-12px_rgba(22,22,20,0.16)]',
              info: 'border-[#E6E4DF] bg-white shadow-[0_8px_24px_-12px_rgba(22,22,20,0.16)]',
            };

            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
                className={`pointer-events-auto rounded-lg border p-3.5 flex items-start gap-3 text-sm text-[#161614] ${borderColors[toast.type]}`}
                id={`toast-${toast.id}`}
              >
                {icons[toast.type]}
                <div className="flex-1 min-w-0 pr-1">
                  <p className="font-semibold text-xs text-[#161614] leading-tight">{toast.title}</p>
                  {toast.message && (
                    <p className="text-xs text-[#57554F] mt-1 leading-relaxed">{toast.message}</p>
                  )}
                  {toast.action && (
                    <button
                      onClick={() => {
                        toast.action?.onClick();
                        dismissToast(toast.id);
                      }}
                      className="mt-2 text-xs font-semibold text-neutral-900 underline hover:text-black"
                    >
                      {toast.action.label}
                    </button>
                  )}
                </div>
                <button
                  onClick={() => dismissToast(toast.id)}
                  className="text-neutral-400 hover:text-neutral-700 p-0.5 rounded transition-colors"
                  aria-label="Close notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
