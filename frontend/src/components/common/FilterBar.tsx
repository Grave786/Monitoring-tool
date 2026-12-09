import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Search,
  Users,
  RotateCcw,
  AlertCircle,
  Loader2,
  ChevronDown,
  X,
  RefreshCw,
} from 'lucide-react';
import { User } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export type DatePreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';

export interface BaseFilterState {
  preset: DatePreset;
  from: string;
  to: string;
  userId: string;
}

export function getIstTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function shiftIstDate(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function getDaysInRange(from: string, to: string): number {
  if (!from || !to) return 0;
  const fromDt = new Date(`${from}T00:00:00.000+05:30`);
  const toDt = new Date(`${to}T00:00:00.000+05:30`);
  if (Number.isNaN(fromDt.getTime()) || Number.isNaN(toDt.getTime())) return 0;
  return Math.floor((toDt.getTime() - fromDt.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}

export function formatShortIstDate(dateStr: string): string {
  if (!dateStr) return '';
  const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(dt);
}

export function formatDateRangeLabel(from: string, to: string, preset: DatePreset): string {
  const today = getIstTodayStr();
  if (preset === 'today' || (from === today && to === today)) {
    return 'Today';
  }
  if (preset === 'yesterday') {
    return 'Yesterday';
  }
  if (from === to) {
    return formatShortIstDate(from);
  }
  return `${formatShortIstDate(from)} - ${formatShortIstDate(to)}`;
}

export function validateIstDateRange(from: string, to: string, maxRangeDays: number = 31): string | null {
  const today = getIstTodayStr();
  if (!from || !to) {
    return 'Please select both From and To dates.';
  }
  if (from > today || to > today) {
    return 'Future dates are not allowed.';
  }
  if (from > to) {
    return '"From" date must be on or before "To" date.';
  }
  const days = getDaysInRange(from, to);
  if (days > maxRangeDays) {
    return `Date range cannot exceed ${maxRangeDays} days.`;
  }
  return null;
}

export function useDebouncedValue<T>(value: T, delayMs: number = 400): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

const SESSION_PREFIX = 'workforce_filters:';
const SHARED_SESSION_PREFIX = 'workforce_shared_filters:';

export function useSharedFilters(): [
  BaseFilterState,
  React.Dispatch<React.SetStateAction<BaseFilterState>>,
  () => void
] {
  const { user } = useAuth();
  const userKey = user?._id || user?.id || '';
  const storageKey = userKey ? `${SHARED_SESSION_PREFIX}${userKey}` : '';

  const getDefaults = (): BaseFilterState => {
    const today = getIstTodayStr();
    return { preset: 'today', from: today, to: today, userId: '' };
  };

  const [state, setState] = useState<BaseFilterState>(() => {
    const defaults = getDefaults();
    if (!storageKey) return defaults;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        return { ...defaults, ...JSON.parse(raw) };
      }
    } catch {
      // ignore storage errors
    }
    return defaults;
  });

  useEffect(() => {
    if (!userKey) {
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const k = sessionStorage.key(i);
          if (k && (k.startsWith(SHARED_SESSION_PREFIX) || k.startsWith(SESSION_PREFIX))) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {
        // ignore
      }
      return;
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, storageKey, userKey]);

  const reset = () => {
    const defaults = getDefaults();
    setState(defaults);
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  };

  return [state, setState, reset];
}

export function usePersistentFilters<T extends Record<string, any>>(
  pageKey: string,
  defaults: T
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const { user } = useAuth();
  const userKey = user?._id || user?.id || '';
  const storageKey = userKey ? `${SESSION_PREFIX}${userKey}:${pageKey}` : '';

  const [state, setState] = useState<T>(() => {
    if (!storageKey) return defaults;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        return { ...defaults, ...JSON.parse(raw) };
      }
    } catch {
      // ignore storage errors
    }
    return defaults;
  });

  useEffect(() => {
    if (!userKey) {
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const k = sessionStorage.key(i);
          if (k && (k.startsWith(SESSION_PREFIX) || k.startsWith(SHARED_SESSION_PREFIX))) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {
        // ignore
      }
      return;
    }

    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, storageKey, userKey]);

  const reset = () => {
    setState(defaults);
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  };

  return [state, setState, reset];
}

interface DateFilterControlProps {
  from: string;
  to: string;
  preset: DatePreset;
  maxRangeDays?: number;
  rangeHint?: string;
  onChange: (next: { from: string; to: string; preset: DatePreset }) => void;
}

export const DateFilterControl: React.FC<DateFilterControlProps> = ({
  from,
  to,
  preset,
  maxRangeDays = 31,
  rangeHint,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(preset === 'custom');
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [draftError, setDraftError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const today = getIstTodayStr();

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    setShowCustom(preset === 'custom');
  }, [from, to, preset]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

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
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-2 px-3 py-1.5 bg-slate-900 border rounded-lg text-xs font-medium transition-colors cursor-pointer ${
          activeRangeError
            ? 'border-red-500/60 text-red-300'
            : 'border-slate-700 hover:border-slate-600 text-white'
        }`}
        title={rangeHint || 'Filter by IST date range'}
      >
        <Calendar className="w-4 h-4 text-brand-400 shrink-0" />
        <span className="text-slate-400">Date:</span>
        <span className="whitespace-nowrap">{formatDateRangeLabel(from, to, preset)}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-72 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-3 z-40 space-y-2.5">
          <div className="flex flex-col gap-1">
            {presets.map((p) => {
              const isSelected = p.key === 'custom' ? showCustom : !showCustom && preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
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
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">From (IST)</label>
                  <input
                    type="date"
                    value={draftFrom}
                    max={today}
                    onChange={(e) => {
                      setDraftFrom(e.target.value);
                      setDraftError(null);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">To (IST)</label>
                  <input
                    type="date"
                    value={draftTo}
                    max={today}
                    onChange={(e) => {
                      setDraftTo(e.target.value);
                      setDraftError(null);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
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
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyCustom}
                  className="px-3 py-1 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white"
                >
                  Apply
                </button>
              </div>
            </div>
          )}

          {rangeHint && (
            <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">{rangeHint}</p>
          )}
        </div>
      )}
    </div>
  );
};

interface EmployeeFilterControlProps {
  userId: string;
  users: User[];
  onChange: (userId: string) => void;
}

export const EmployeeFilterControl: React.FC<EmployeeFilterControlProps> = ({
  userId,
  users,
  onChange,
}) => (
  <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg">
    <Users className="w-4 h-4 text-sky-400 shrink-0" />
    <span className="text-xs font-medium text-slate-400">Employee:</span>
    <select
      aria-label="Filter by employee"
      value={userId}
      onChange={(e) => onChange(e.target.value)}
      className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer max-w-[190px]"
    >
      <option value="" className="bg-slate-900 text-slate-300">
        All employees ({users.length})
      </option>
      {users.map((u) => {
        const uid = u._id || u.id || '';
        return (
          <option key={uid} value={uid} className="bg-slate-900 text-white">
            {u.name} ({u.email})
          </option>
        );
      })}
    </select>
  </div>
);

export const FilterResetButton: React.FC<{ onReset: () => void; label?: string }> = ({
  onReset,
  label = 'Reset',
}) => (
  <button
    type="button"
    onClick={onReset}
    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg bg-transparent border border-transparent hover:bg-slate-800/70 hover:border-slate-700 text-xs font-medium text-slate-400 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
    title="Reset to Today and All employees"
  >
    <RotateCcw className="w-3.5 h-3.5" />
    <span>{label}</span>
  </button>
);

interface TableSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}

export const TableSearchInput: React.FC<TableSearchInputProps> = ({
  value,
  onChange,
  placeholder,
  className = 'w-full sm:w-64',
}) => (
  <div className={`relative ${className}`}>
    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full h-8 pl-8 pr-7 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:border-brand-500 transition"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);

export const FilterEmptyState: React.FC<{
  onReset: () => void;
  message?: string;
}> = ({ onReset, message = 'No records for the selected filters' }) => (
  <div className="py-10 px-4 text-center space-y-3">
    <p className="text-xs text-slate-400">{message}</p>
    <button
      type="button"
      onClick={onReset}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition"
    >
      <RotateCcw className="w-3.5 h-3.5" />
      Reset filters
    </button>
  </div>
);

export const FilterErrorBanner: React.FC<{
  error: unknown;
  onRetry: () => void;
}> = ({ error, onRetry }) => {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : 'Request failed.';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
        <span>
          Unable to load data ({msg}). The backend service may be waking up — please wait a moment and retry.
        </span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Retry
      </button>
    </div>
  );
};

export interface FilterSelectOption {
  label: string;
  value: string;
}

export interface FilterSelectConfig {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterSelectOption[];
}

interface FilterBarProps {
  from: string;
  to: string;
  preset: DatePreset;
  onDateChange: (next: { from: string; to: string; preset: DatePreset }) => void;
  userId: string;
  onUserChange: (userId: string) => void;
  users: User[];
  selects?: FilterSelectConfig[];
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  maxRangeDays?: number;
  rangeHint?: string;
  resultCount?: number;
  isFetching?: boolean;
  onClear: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  from,
  to,
  preset,
  onDateChange,
  userId,
  onUserChange,
  users,
  selects = [],
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  maxRangeDays = 31,
  rangeHint,
  resultCount,
  isFetching = false,
  onClear,
}) => {
  const rangeError = validateIstDateRange(from, to, maxRangeDays);

  return (
    <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <DateFilterControl
            from={from}
            to={to}
            preset={preset}
            maxRangeDays={maxRangeDays}
            rangeHint={rangeHint}
            onChange={onDateChange}
          />
          <EmployeeFilterControl userId={userId} users={users} onChange={onUserChange} />
          {selects.map((sel) => (
            <div
              key={sel.id}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700"
            >
              <span className="text-xs text-slate-400">{sel.label}:</span>
              <select
                aria-label={sel.label}
                value={sel.value}
                onChange={(e) => sel.onChange(e.target.value)}
                className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
              >
                {sel.options.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900 text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {typeof resultCount === 'number' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-slate-950/80 border border-slate-800 text-slate-300">
              {isFetching && <Loader2 className="w-3 h-3 animate-spin text-brand-400" />}
              {resultCount} {resultCount === 1 ? 'result' : 'results'}
            </span>
          )}
          {onSearchChange && (
            <TableSearchInput
              value={searchValue || ''}
              onChange={onSearchChange}
              placeholder={searchPlaceholder}
            />
          )}
          <FilterResetButton onReset={onClear} />
        </div>
      </div>

      {rangeError && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{rangeError}</span>
        </div>
      )}
    </div>
  );
};
