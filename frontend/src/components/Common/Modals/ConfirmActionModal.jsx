import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle, Info, Loader2, X, ArrowLeft } from 'lucide-react';

const VARIANT_STYLES = {
  danger: {
    icon: AlertTriangle,
    iconBg: 'bg-rose-500/15 border-rose-500/30 text-rose-400',
    titleColor: 'text-rose-300',
    confirmBtn: 'bg-rose-600 hover:bg-rose-500 text-white border-0'
  },
  warning: {
    icon: AlertTriangle,
    iconBg: 'bg-amber-500/15 border-amber-500/30 text-amber-400',
    titleColor: 'text-amber-300',
    confirmBtn: 'bg-amber-600 hover:bg-amber-500 text-white border-0'
  },
  primary: {
    icon: CheckCircle,
    iconBg: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
    titleColor: 'text-slate-100',
    confirmBtn: 'btn-primary'
  },
  info: {
    icon: Info,
    iconBg: 'bg-sky-500/15 border-sky-500/30 text-sky-400',
    titleColor: 'text-slate-100',
    confirmBtn: 'btn-primary'
  }
};

export default function ConfirmActionModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  message = 'Are you sure you want to continue?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'danger',
  isBusy = false
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !isBusy) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isBusy, onClose]);

  const cfg = VARIANT_STYLES[variant] || VARIANT_STYLES.danger;
  const Icon = cfg.icon;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
          onClick={() => !isBusy && onClose()}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl will-change-[transform,opacity]"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3.5 bg-slate-950/90 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onClose}
                  className="p-2 -ml-1 rounded-lg bg-slate-800 text-slate-300 min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                  aria-label="Close"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className={`p-1.5 rounded-lg border shrink-0 ${cfg.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className={`text-sm sm:text-base font-bold truncate ${cfg.titleColor}`}>
                  {title}
                </h3>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="hidden sm:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-xs sm:text-sm text-slate-300 leading-relaxed">
              {message}
            </div>

            <div className="sticky bottom-0 p-3.5 bg-slate-950/90 border-t border-slate-800 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="btn btn-secondary min-h-[44px] text-xs sm:text-sm"
              >
                {cancelText}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onConfirm}
                className={`btn min-h-[44px] text-xs sm:text-sm flex items-center justify-center gap-1.5 ${cfg.confirmBtn}`}
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                {confirmText}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
