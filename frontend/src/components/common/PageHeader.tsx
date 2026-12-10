import React from 'react';

interface PageHeaderProps {
  icon: React.ReactNode;
  iconContainerClassName?: string;
  title: string;
  description?: string;
  badge?: React.ReactNode;
  rightSlot?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon,
  iconContainerClassName = 'bg-gradient-to-tr from-brand-600/30 to-blue-500/20 border-brand-500/30 text-brand-400',
  title,
  description,
  badge,
  rightSlot,
  actions,
}) => {
  const resolvedRightSlot = rightSlot ?? actions;
  return (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-4">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2.5 min-w-0">
          <span
            className={`p-2 rounded-xl border shrink-0 flex items-center justify-center ${iconContainerClassName}`}
          >
            {icon}
          </span>
          <span className="truncate">{title}</span>
        </h1>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {description && <p className="text-xs sm:text-sm text-slate-400 mt-1">{description}</p>}
    </div>
    {resolvedRightSlot && <div className="flex items-center gap-2 shrink-0">{resolvedRightSlot}</div>}
  </div>
  );
};
