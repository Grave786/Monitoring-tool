import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
}

export interface DropdownProps {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  leftIcon?: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  loading?: boolean;
  clearable?: boolean;
  clearValue?: string;
  className?: string;
  align?: 'left' | 'right';
  minMenuWidth?: number;
  errorText?: string;
  ariaLabel?: string;
}

export const Dropdown: React.FC<DropdownProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  label,
  leftIcon,
  searchable = false,
  searchPlaceholder = 'Search...',
  size = 'md',
  disabled = false,
  loading = false,
  clearable = false,
  clearValue = '',
  className = '',
  align = 'left',
  minMenuWidth = 220,
  errorText,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openAbove: boolean;
  }>({ top: 0, left: 0, width: minMenuWidth, maxHeight: 260, openAbove: false });

  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const typeAheadRef = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: '',
    timer: null,
  });

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q))
    );
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;

    const desiredWidth = Math.min(
      Math.max(rect.width, minMenuWidth),
      viewportW - margin * 2
    );

    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(140, Math.min(280, openAbove ? spaceAbove : spaceBelow));

    let left = align === 'right' ? rect.right - desiredWidth : rect.left;
    left = Math.max(margin, Math.min(left, viewportW - desiredWidth - margin));

    const top = openAbove ? Math.max(margin, rect.top - gap) : rect.bottom + gap;

    setMenuStyle({
      top,
      left,
      width: desiredWidth,
      maxHeight: availableHeight,
      openAbove,
    });
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(-1);
      return;
    }

    updatePosition();
    const selectedIdx = filteredOptions.findIndex((o) => o.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : filteredOptions.length > 0 ? 0 : -1);

    if (searchable) {
      setTimeout(() => searchInputRef.current?.focus(), 10);
    }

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

    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex < 0 || activeIndex >= filteredOptions.length) {
      setActiveIndex(0);
    }
  }, [filteredOptions.length]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const optionEl = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`
    );
    optionEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (e.key === 'Tab') {
      setOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      }
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      if (filteredOptions.length > 0) setActiveIndex(0);
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      if (filteredOptions.length > 0) setActiveIndex(filteredOptions.length - 1);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && filteredOptions[activeIndex]) {
        selectValue(filteredOptions[activeIndex].value);
      }
      return;
    }

    if (!searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const buf = (typeAheadRef.current.buffer + e.key).toLowerCase();
      typeAheadRef.current.buffer = buf;
      if (typeAheadRef.current.timer) clearTimeout(typeAheadRef.current.timer);
      typeAheadRef.current.timer = setTimeout(() => {
        typeAheadRef.current.buffer = '';
      }, 500);

      const matchIdx = filteredOptions.findIndex((o) =>
        o.label.toLowerCase().startsWith(buf)
      );
      if (matchIdx >= 0) setActiveIndex(matchIdx);
    }
  };

  const heightClass = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3 text-xs';
  const showClear = clearable && !disabled && value !== clearValue && value !== '';

  return (
    <div className={`relative inline-flex w-full sm:w-auto ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel || label || placeholder}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        title={selectedOption ? selectedOption.label : placeholder}
        className={`w-full sm:w-auto inline-flex items-center justify-between gap-2 ${heightClass} rounded-lg bg-slate-900 border ${
          errorText
            ? 'border-red-500/60 text-red-200'
            : open
            ? 'border-brand-500 ring-2 ring-brand-500/20 text-white'
            : 'border-slate-700 hover:border-slate-600 text-white'
        } font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-w-0`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 text-brand-400 animate-spin shrink-0" />
          ) : (
            leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>
          )}
          {label && <span className="text-slate-400 shrink-0">{label}</span>}
          <span className="truncate text-left">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {showClear && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange(clearValue);
              }}
              className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 motion-reduce:transition-none ${
              open ? 'rotate-180 text-white' : ''
            }`}
          />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              top: menuStyle.openAbove ? undefined : `${menuStyle.top}px`,
              bottom: menuStyle.openAbove ? `${window.innerHeight - menuStyle.top}px` : undefined,
              left: `${menuStyle.left}px`,
              width: `${menuStyle.width}px`,
            }}
            className="fixed z-[60] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
          >
            {searchable && (
              <div className="p-2 border-b border-slate-800 bg-slate-950/60">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder-slate-400 focus:outline-none focus:border-brand-500"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {errorText && (
              <div className="px-3 py-2 text-[11px] text-red-300 bg-red-500/10 border-b border-red-500/20">
                {errorText}
              </div>
            )}

            <div
              id={listboxId}
              role="listbox"
              style={{ maxHeight: `${menuStyle.maxHeight}px` }}
              className="overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent"
            >
              {loading && filteredOptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">Loading...</div>
              ) : filteredOptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">No results</div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      id={`${listboxId}-opt-${idx}`}
                      data-option-index={idx}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      title={opt.description ? `${opt.label} (${opt.description})` : opt.label}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectValue(opt.value)}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-brand-500/15 text-brand-200 border border-brand-500/30'
                          : isActive
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 flex-1">
                        {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium truncate">{opt.label}</span>
                          {opt.description && (
                            <span className="block text-[11px] text-slate-400 truncate">
                              {opt.description}
                            </span>
                          )}
                        </span>
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-brand-400 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
