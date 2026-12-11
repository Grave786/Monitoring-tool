import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';

export interface DataViewField {
  label: string;
  value: React.ReactNode;
}

export interface DataViewSection {
  title?: string;
  fields: DataViewField[];
}

export interface DataViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  sections: DataViewSection[];
  imageUrl?: string;
  imageAlt?: string;
  isLoading?: boolean;
  emptyMessage?: string;
  actions?: React.ReactNode;
}

export function isInteractiveRowClick(e: React.MouseEvent<HTMLElement>): boolean {
  const target = e.target as HTMLElement | null;
  if (!target) return false;
  return Boolean(
    target.closest('button, a, input, select, textarea, label, [role="button"], [data-row-ignore]')
  );
}

export function handleRowKeyDown(e: React.KeyboardEvent<HTMLElement>, onOpen: () => void): void {
  if (e.key === 'Enter') {
    const target = e.target as HTMLElement | null;
    if (target && target !== e.currentTarget && target.closest('button, a, input, select, textarea')) {
      return;
    }
    e.preventDefault();
    onOpen();
  }
}

export function formatIstDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }) + ' IST';
}

export function formatDurationSeconds(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || Number.isNaN(seconds)) return '—';
  const total = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export const DataViewModal: React.FC<DataViewModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  sections,
  imageUrl,
  imageAlt = 'Preview',
  isLoading = false,
  emptyMessage = 'No details available for this record.',
  actions,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasFields = sections.some((s) => s.fields.length > 0);

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-start justify-between gap-4 bg-slate-950/60 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white truncate">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-brand-400" />
              <span>Loading record details...</span>
            </div>
          ) : !hasFields && !imageUrl ? (
            <div className="py-10 text-center text-xs text-slate-400">{emptyMessage}</div>
          ) : (
            <>
              {imageUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                  <img
                    src={imageUrl}
                    alt={imageAlt}
                    className="w-full max-h-72 object-contain mx-auto"
                  />
                </div>
              )}

              {sections.map((section, sIdx) => (
                <div key={sIdx} className="space-y-2.5">
                  {section.title && (
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {section.title}
                    </h4>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 border border-slate-800/80 rounded-xl p-4">
                    {section.fields.map((field, fIdx) => (
                      <div key={fIdx} className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          {field.label}
                        </p>
                        <div className="text-xs text-slate-200 mt-0.5 break-words">
                          {field.value ?? '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 transition ml-auto"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
