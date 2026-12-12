import React from 'react';
import { X } from 'lucide-react';

interface MirvaSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const MirvaSheet: React.FC<MirvaSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'md:max-w-lg',
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/65 backdrop-blur-sm p-0 md:p-4 mada-sheet-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidthClass} mada-card rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col mada-sheet-panel`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-400/40" />
        </div>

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

        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
