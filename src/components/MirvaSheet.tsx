import React from 'react';
import { X } from 'lucide-react';

interface MirvaSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  /** When true, renders as a centered modal card on all screen sizes */
  centered?: boolean;
}

export const MirvaSheet: React.FC<MirvaSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'md:max-w-lg',
  centered = false,
}) => {
  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex justify-center bg-black/65 backdrop-blur-sm mada-sheet-backdrop ${
        centered ? 'items-center p-4' : 'items-end md:items-center p-0 md:p-4'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`relative z-[110] w-full ${maxWidthClass} mada-card shadow-2xl overflow-hidden max-h-[88vh] flex flex-col ${
          centered
            ? 'rounded-3xl mada-dialog-enter'
            : 'rounded-t-3xl md:rounded-3xl mada-sheet-panel'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {!centered && (
          <div className="md:hidden pt-3 pb-1 flex justify-center">
            <div className="w-10 h-1.5 rounded-full bg-slate-400/40" />
          </div>
        )}

        <div className="px-5 py-4 border-b border-[var(--mada-border)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-bold text-[var(--mada-text)] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--mada-muted)] mt-0.5 line-clamp-2">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center mada-elevated hover:border-emerald-500/40 text-[var(--mada-muted)] hover:text-[var(--mada-text)] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className={`p-5 overflow-y-auto mada-scroll-container ${
            centered ? '' : 'pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
