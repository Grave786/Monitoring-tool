import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Calendar, ChevronDown } from 'lucide-react';
import {
  DatePreset,
  formatDateRangeLabel,
  getIstTodayStr,
  shiftIstDate,
  validateIstDateRange,
} from './FilterBar';

export interface DateRangeFilterProps {
  from: string;
  to: string;
  preset: DatePreset;
  maxRangeDays?: number;
  rangeHint?: string;
  onChange: (next: { from: string; to: string; preset: DatePreset }) => void;
  className?: string;
}

export const DateRangeFilter: React.FC<DateRangeFilterProps> = ({
  from,
  to,
  preset,
  maxRangeDays = 31,
  rangeHint,
  onChange,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(preset === 'custom');
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; openAbove: boolean }>({
    top: 0,
    left: 0,
    width: 380,
    openAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const today = getIstTodayStr();

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    setShowCustom(preset === 'custom');
  }, [from, to, preset]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;

    const width = Math.min(showCustom ? 400 : 240, viewportW - margin * 2);
    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow;
    const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));
    const top = openAbove ? Math.max(margin, rect.top - gap) : rect.bottom + gap;

    setPos({ top, left, width, openAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, showCustom]);

  const applyPreset = (p: DatePreset) => {
    const t = getIstTodayStr();
    setDraftError(null);
    if (p === 'today') {
      onChange({ from: t, to: t, preset: 'today' });
      setOpen(false);
    } else if (p === 'yesterday') {
      const y = shiftIstDate(t, -1);
      onChange({ from: y, to: y, preset: 'yesterday' });
      setOpen(false);
    } else if (p === 'last7') {
      onChange({ from: shiftIstDate(t, -6), to: t, preset: 'last7' });
      setOpen(false);
    } else if (p === 'last30') {
      onChange({ from: shiftIstDate(t, -29), to: t, preset: 'last30' });
      setOpen(false);
    } else {
      setDraftFrom(from);
      setDraftTo(to);
      setShowCustom(true);
    }
  };

  const applyCustom = () => {
    const err = validateIstDateRange(draftFrom, draftTo, maxRangeDays);
    if (err) {
      setDraftError(err);
      return;
    }
    setDraftError(null);
    onChange({ from: draftFrom, to: draftTo, preset: 'custom' });
    setOpen(false);
  };

  const presets: { key: DatePreset; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'last7', label: 'Last 7 days' },
    ...(maxRangeDays >= 30 ? [{ key: 'last30' as DatePreset, label: 'Last 30 days' }] : []),
    { key: 'custom', label: 'Custom range' },
  ];

  const activeRangeError = validateIstDateRange(from, to, maxRangeDays);

  return (
    <div className={`relative inline-flex w-full sm:w-auto ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        title={rangeHint || 'Filter by IST date range'}
        className={`w-full sm:w-auto inline-flex items-center justify-between gap-2 h-10 px-3 rounded-lg bg-slate-900 border ${
          activeRangeError
            ? 'border-red-500/60 text-red-300'
            : open
            ? 'border-brand-500 ring-2 ring-brand-500/20 text-white'
            : 'border-slate-700 hover:border-slate-600 text-white'
        } text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-brand-400 shrink-0" />
          <span className="text-slate-400 shrink-0">Date:</span>
          <span className="truncate whitespace-nowrap">
            {formatDateRangeLabel(from, to, preset)}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="dialog"
            aria-label="Select IST date range"
            style={{
              top: pos.openAbove ? undefined : `${pos.top}px`,
              bottom: pos.openAbove ? `${window.innerHeight - pos.top}px` : undefined,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
            }}
            className="fixed z-[60] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
          >
            <div className={`flex ${showCustom ? 'flex-col sm:flex-row gap-3' : 'flex-col'}`}>
              <div className={`flex flex-col gap-1 ${showCustom ? 'sm:w-36 sm:border-r sm:border-slate-800 sm:pr-3' : ''}`}>
                {presets.map((p) => {
                  const isSelected = p.key === 'custom' ? showCustom : !showCustom && preset === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyPreset(p.key)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                        isSelected
                          ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {showCustom && (
                <div className="flex-1 space-y-3">
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        From (IST)
                      </label>
                      <input
                        type="date"
                        value={draftFrom}
                        max={today}
                        onChange={(e) => {
                          setDraftFrom(e.target.value);
                          setDraftError(null);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        To (IST)
                      </label>
                      <input
                        type="date"
                        value={draftTo}
                        max={today}
                        onChange={(e) => {
                          setDraftTo(e.target.value);
                          setDraftError(null);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>

                  {draftError && (
                    <p className="text-[11px] text-red-400 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{draftError}</span>
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFrom(from);
                        setDraftTo(to);
                        setDraftError(null);
                        setOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyCustom}
                      className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}
            </div>

            {rangeHint && (
              <p className="text-[10px] text-slate-400 pt-2 mt-2 border-t border-slate-800/80">
                {rangeHint}
              </p>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
