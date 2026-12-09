import React from 'react';

interface FilterToolbarProps {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  children,
  actions,
  className = '',
}) => (
  <div
    className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-slate-900/50 border border-slate-800/80 rounded-xl p-3 backdrop-blur-sm ${className}`}
  >
    <div className="flex flex-wrap items-center gap-3 min-w-0">{children}</div>
    {actions && (
      <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>
    )}
  </div>
);
